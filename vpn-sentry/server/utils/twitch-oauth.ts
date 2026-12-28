import { createHash, randomBytes } from 'node:crypto'
import type { Me } from '@vpn/contracts'
import { FoundationError } from './api-error'
import { decryptTokens, encryptTokens, type Tokens } from './token-crypto'
import {
  canAuthorizeConnection,
  getFoundationRepository,
  type FoundationRepository,
  type Credential,
  type StoredConnection
} from './private-database'

export type TwitchConfig = {
  clientId: string
  clientSecret: string
  redirectUri: string
  monitorOrigin: string
  encryptionKey: string
  keyVersion: string
}
export type TwitchIdentity = {
  clientId: string
  userId: string
  login: string
  scopes: string[]
  expiresIn: number
}
export type TwitchGateway = {
  exchange: (code: string) => Promise<Tokens & { expiresIn: number }>
  refresh: (refreshToken: string) => Promise<Tokens & { expiresIn: number }>
  validate: (accessToken: string) => Promise<TwitchIdentity | null>
  revoke: (accessToken: string) => Promise<void>
}
export type TwitchOAuthCallbackFailure = {
  stage:
    | 'configuration'
    | 'input'
    | 'consume_transaction'
    | 'exchange_code'
    | 'validate_token'
    | 'validate_identity'
    | 'encrypt_credential'
    | 'persist_connection'
    | 'persist_upgrade'
  statusCode: number
  providerFailure?: 'network' | 'http' | 'invalid_response'
  providerStatus?: number
}
type TwitchProviderFailure = NonNullable<TwitchOAuthCallbackFailure['providerFailure']>
class TwitchProviderError extends FoundationError {
  constructor(
    readonly providerFailure: TwitchProviderFailure,
    readonly providerStatus?: number
  ) {
    super(503)
  }
}
export const clipCapabilityScopes = {
  clip_download: 'channel:manage:clips',
  clip_create: 'clips:edit'
} as const
const hash = (value: string) => createHash('sha256').update(value).digest('hex')

export function createTwitchOAuthService(
  config: TwitchConfig,
  repository: FoundationRepository,
  gateway: TwitchGateway,
  now = () => new Date()
) {
  function validateConfig() {
    if (!config.clientId || !config.clientSecret || !config.redirectUri || !config.monitorOrigin)
      throw new FoundationError(503)
    const origin = new URL(config.monitorOrigin)
    if (
      origin.origin !== config.monitorOrigin ||
      (origin.protocol !== 'https:' &&
        origin.hostname !== 'localhost' &&
        origin.hostname !== '127.0.0.1')
    )
      throw new FoundationError(503)
    if (
      config.redirectUri !==
      `${config.monitorOrigin}/api/sentry/provider-connections/twitch/callback`
    )
      throw new FoundationError(503)
    encryptTokens({ accessToken: '', refreshToken: '' }, config.encryptionKey, config.keyVersion)
  }
  function encrypt(
    value: Tokens,
    expiresIn: number,
    time: Date,
    retryUntil: string | null = null
  ): Credential {
    return {
      ...encryptTokens(value, config.encryptionKey, config.keyVersion),
      expiresAt: new Date(time.getTime() + expiresIn * 1000).toISOString(),
      validatedAt: time.toISOString(),
      retryUntil
    }
  }
  const decrypt = (value: Credential) =>
    decryptTokens(value, config.encryptionKey, config.keyVersion)

  async function finishRevocation(value: StoredConnection | null, time: Date): Promise<boolean> {
    if (!value || value.connection.status === 'revoked') return true
    if (!value.credential) return true
    if (value.credential.retryUntil && value.credential.retryUntil <= time.toISOString())
      return false
    try {
      await gateway.revoke(decrypt(value.credential).accessToken)
    } catch {
      return false
    }
    return true
  }

  const sameCredential = (a: Credential | null, b: Credential | null) =>
    a?.ciphertext === b?.ciphertext && a?.iv === b?.iv && a?.tag === b?.tag

  async function commitRevocation(userId: string, expected: StoredConnection, time: Date) {
    await repository.withConnection(userId, async (current, locked) => {
      if (
        current?.connection.status !== 'revocation_pending' ||
        !sameCredential(current.credential, expected.credential)
      )
        return
      await locked.setStatus('revoked', current.connection.revokedAt ?? time.toISOString())
      await locked.deleteCredential()
    })
  }

  return {
    async beginTwitchAuthorization(
      user: Me,
      consent: { consentVersion: string; consentAccepted: boolean; capabilities?: string[] },
      browserNonce: string
    ) {
      validateConfig()
      const upgrade = consent.consentVersion === 'clip-processing-v1'
      const capability =
        consent.capabilities?.length === 1
          ? (consent.capabilities[0] as keyof typeof clipCapabilityScopes)
          : null
      const capabilityScope = capability ? clipCapabilityScopes[capability] : null
      if (
        !browserNonce ||
        consent.consentAccepted !== true ||
        (!upgrade &&
          (consent.consentVersion !== 'monitoring-v1' || consent.capabilities !== undefined)) ||
        (upgrade && (!capability || !capabilityScope))
      )
        throw new FoundationError(400)
      const current = await repository.getConnection(user.userId)
      if (
        upgrade
          ? current?.connection.status !== 'connected' || !current.credential
          : !canAuthorizeConnection(current)
      )
        throw new FoundationError(409)
      const requiredScopes = upgrade
        ? [...new Set([...(current!.credential!.scopes ?? []), capabilityScope!])]
        : []
      const state = randomBytes(32).toString('base64url')
      await repository.createAuthorization({
        stateHash: hash(state),
        userId: user.userId,
        nonceHash: hash(browserNonce),
        consentVersion: upgrade ? 'clip-processing-v1' : 'monitoring-v1',
        connectionId: upgrade ? current!.connection.id : undefined,
        providerUserId: upgrade ? current!.connection.providerUserId : undefined,
        credentialFingerprint: upgrade ? hash(current!.credential!.ciphertext) : undefined,
        requiredScopes,
        expiresAt: new Date(now().getTime() + 600000).toISOString()
      })
      const url = new URL('https://id.twitch.tv/oauth2/authorize')
      for (const [name, value] of Object.entries({
        client_id: config.clientId,
        redirect_uri: config.redirectUri,
        response_type: 'code',
        scope: requiredScopes.join(' '),
        state,
        force_verify: 'true'
      }))
        url.searchParams.set(name, value)
      return { authorizationUrl: url.toString() }
    },
    async completeTwitchAuthorization(
      user: Me,
      input: { code: string; state: string; browserNonce: string },
      reportFailure?: (failure: TwitchOAuthCallbackFailure) => void
    ) {
      let stage: TwitchOAuthCallbackFailure['stage'] = 'configuration'
      try {
        validateConfig()
        const time = now()
        stage = 'input'
        if (!input.code || !input.state || !input.browserNonce) throw new FoundationError(400)
        stage = 'consume_transaction'
        const authorization = await repository.consumeAuthorization(
          hash(input.state),
          hash(input.browserNonce),
          user.userId,
          time.toISOString()
        )
        if (!authorization) throw new FoundationError(400)
        const upgrade = authorization.consentVersion === 'clip-processing-v1'
        stage = 'exchange_code'
        const tokens = await gateway.exchange(input.code)
        try {
          stage = 'validate_token'
          const identity = await gateway.validate(tokens.accessToken)
          stage = 'validate_identity'
          if (
            !identity ||
            identity.clientId !== config.clientId ||
            !identity.userId ||
            !identity.login ||
            (upgrade
              ? identity.userId !== authorization.providerUserId ||
                !(authorization.requiredScopes ?? []).every((scope) =>
                  identity.scopes.includes(scope)
                )
              : identity.scopes.length !== 0)
          )
            throw new FoundationError(400)
          stage = 'encrypt_credential'
          const credential = {
            ...encrypt(tokens, identity.expiresIn, time),
            scopes: identity.scopes
          }
          if (upgrade) {
            stage = 'persist_upgrade'
            await repository.withConnection(user.userId, async (current, locked) => {
              if (
                !current?.credential ||
                current.connection.status !== 'connected' ||
                current.connection.id !== authorization.connectionId ||
                current.connection.providerUserId !== authorization.providerUserId ||
                hash(current.credential.ciphertext) !== authorization.credentialFingerprint
              )
                throw new FoundationError(409)
              await locked.saveCredential(credential)
            })
          } else {
            stage = 'persist_connection'
            await repository.saveConnection(
              user.userId,
              { userId: identity.userId, login: identity.login },
              credential,
              time.toISOString()
            )
          }
        } catch (error) {
          // A token issued by Twitch must not be left usable after a failed link.
          try {
            await repository.withConnection(user.userId, async (current) => {
              if (
                current?.credential &&
                decrypt(current.credential).accessToken === tokens.accessToken
              )
                return
              await gateway.revoke(tokens.accessToken)
            })
          } catch {
            /* No raw provider error is logged. */
          }
          throw error instanceof FoundationError ? error : new FoundationError(503)
        }
      } catch (error) {
        try {
          reportFailure?.({
            stage,
            statusCode: error instanceof FoundationError ? error.statusCode : 503,
            ...(error instanceof TwitchProviderError
              ? {
                  providerFailure: error.providerFailure,
                  providerStatus: error.providerStatus
                }
              : {})
          })
        } catch {
          /* Diagnostics must not change OAuth behavior. */
        }
        throw error instanceof FoundationError ? error : new FoundationError(503)
      }
    },
    async cancelTwitchAuthorization(user: Me, input: { state: string; browserNonce: string }) {
      if (
        !input.state ||
        !input.browserNonce ||
        !(await repository.consumeAuthorization(
          hash(input.state),
          hash(input.browserNonce),
          user.userId,
          now().toISOString()
        ))
      )
        throw new FoundationError(400)
    },
    async getTwitchConnection(user: Me) {
      const value = await repository.getConnection(user.userId)
      return value ? { ...value.connection, canReconnect: canAuthorizeConnection(value) } : null
    },
    async disconnectTwitch(user: Me) {
      validateConfig()
      const time = now()
      // Commit local withdrawal before any remote call. Worker and API share locks.
      await repository.withConnection(user.userId, async (value, locked) => {
        if (
          !value ||
          value.connection.status === 'revoked' ||
          value.connection.status === 'revocation_pending'
        )
          return
        await locked.setStatus('revocation_pending', time.toISOString())
        if (value.credential)
          await locked.saveCredential({
            ...value.credential,
            retryUntil: new Date(time.getTime() + 86400000).toISOString()
          })
      })
      const snapshot = await repository.withConnection(user.userId, async (value) => value)
      if (!snapshot || snapshot.connection.status === 'revoked') return 'revoked'
      if (await finishRevocation(snapshot, time)) {
        await commitRevocation(user.userId, snapshot, time)
        return 'revoked'
      }
      if (snapshot.credential?.retryUntil && snapshot.credential.retryUntil <= time.toISOString()) {
        await repository.withConnection(user.userId, async (current, locked) => {
          if (
            current?.connection.status !== 'revocation_pending' ||
            !sameCredential(current.credential, snapshot.credential)
          )
            return
          await locked.deleteCredential()
          await locked.audit('revocation_failed')
        })
      }
      return 'revocation_pending'
    },
    async validateStoredConnections(time: Date, options: { maxDurationMs?: number } = {}) {
      validateConfig()
      const deadline = Date.now() + (options.maxDurationMs ?? Infinity)
      const result = { checked: 0, expired: 0, failed: 0, deferred: 0 }
      const users = await repository.listWorkUsers()
      for (const [index, userId] of users.entries()) {
        if (Date.now() >= deadline) {
          result.deferred = users.length - index
          break
        }
        try {
          if (!(await repository.recordWorkAttempt(userId))) continue
          const snapshot = await repository.withConnection(userId, async (value) => value)
          if (!snapshot || !snapshot.credential) continue
          if (snapshot.connection.status === 'revocation_pending') {
            if (await finishRevocation(snapshot, time))
              await commitRevocation(userId, snapshot, time)
            else if (
              snapshot.credential.retryUntil &&
              snapshot.credential.retryUntil <= time.toISOString()
            ) {
              await repository.withConnection(userId, async (current, locked) => {
                if (
                  current?.connection.status !== 'revocation_pending' ||
                  !sameCredential(current.credential, snapshot.credential)
                )
                  return
                await locked.deleteCredential()
                await locked.audit('revocation_failed')
              })
            } else result.failed++
            continue
          }
          if (snapshot.connection.status !== 'connected') continue
          result.checked++
          let credential = snapshot.credential
          let tokens = decrypt(credential)
          if (new Date(credential.expiresAt).getTime() <= time.getTime() + 60000) {
            try {
              const refreshed = await gateway.refresh(tokens.refreshToken)
              tokens = refreshed
              credential = {
                ...encrypt(tokens, refreshed.expiresIn, time),
                scopes: credential.scopes ?? []
              }
            } catch (error) {
              if (error instanceof FoundationError && error.statusCode === 401) {
                await repository.withConnection(userId, async (current, locked) => {
                  if (
                    current?.connection.status !== 'connected' ||
                    !sameCredential(current.credential, snapshot.credential)
                  )
                    return
                  await locked.setStatus('expired', null)
                  await locked.audit('authorization_expired')
                  result.expired++
                })
              } else result.failed++
              continue
            }
          }
          let identity: TwitchIdentity | null
          try {
            identity = await gateway.validate(tokens.accessToken)
          } catch {
            result.failed++
            if (credential !== snapshot.credential)
              await repository.withConnection(userId, async (current, locked) => {
                if (
                  current?.connection.status === 'connected' &&
                  sameCredential(current.credential, snapshot.credential)
                )
                  await locked.saveCredential(credential)
              })
            continue
          }
          const valid = Boolean(
            identity &&
            identity.clientId === config.clientId &&
            identity.userId === snapshot.connection.providerUserId &&
            (credential.scopes ?? []).every((scope) => identity!.scopes.includes(scope))
          )
          await repository.withConnection(userId, async (current, locked) => {
            if (
              current?.connection.status !== 'connected' ||
              !sameCredential(current.credential, snapshot.credential)
            )
              return
            if (!valid) {
              await locked.setStatus('expired', null)
              await locked.audit('authorization_expired')
              result.expired++
              return
            }
            await locked.saveCredential({
              ...credential,
              expiresAt: new Date(time.getTime() + identity!.expiresIn * 1000).toISOString(),
              validatedAt: time.toISOString()
            })
          })
        } catch {
          result.failed++
        }
      }
      return result
    }
  }
}

export function createTwitchGateway(config: TwitchConfig, fetcher = fetch): TwitchGateway {
  async function request(path: string, options: RequestInit) {
    try {
      return await fetcher(`https://id.twitch.tv/oauth2/${path}`, {
        ...options,
        signal: AbortSignal.timeout(10000)
      })
    } catch {
      throw new TwitchProviderError('network')
    }
  }
  async function token(params: Record<string, string>) {
    const response = await request('token', {
      method: 'POST',
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        ...params
      })
    })
    if (
      params.grant_type === 'refresh_token' &&
      (response.status === 400 || response.status === 401)
    )
      throw new FoundationError(401)
    if (!response.ok) throw new TwitchProviderError('http', response.status)
    let value: {
      access_token: string
      refresh_token: string
      expires_in: number
    }
    try {
      value = (await response.json()) as typeof value
    } catch {
      throw new TwitchProviderError('invalid_response')
    }
    if (
      !value.access_token ||
      !value.refresh_token ||
      !Number.isFinite(value.expires_in) ||
      value.expires_in <= 0
    )
      throw new TwitchProviderError('invalid_response')
    return {
      accessToken: value.access_token,
      refreshToken: value.refresh_token,
      expiresIn: value.expires_in
    }
  }
  return {
    exchange: (code) =>
      token({ grant_type: 'authorization_code', code, redirect_uri: config.redirectUri }),
    refresh: (refreshToken) => token({ grant_type: 'refresh_token', refresh_token: refreshToken }),
    async validate(accessToken) {
      const response = await request('validate', {
        headers: { Authorization: `OAuth ${accessToken}` }
      })
      if (response.status === 401) return null
      if (!response.ok) throw new TwitchProviderError('http', response.status)
      let value: {
        client_id: string
        user_id: string
        login: string
        scopes: string[] | null
        expires_in: number
      }
      try {
        value = (await response.json()) as typeof value
      } catch {
        throw new TwitchProviderError('invalid_response')
      }
      // Twitch represents no granted scopes as null in real validate responses.
      const scopes = value.scopes === null ? [] : value.scopes
      if (
        !value.client_id ||
        !value.user_id ||
        !value.login ||
        !Array.isArray(scopes) ||
        scopes.some((scope) => typeof scope !== 'string' || !/^[a-z_:]+$/.test(scope)) ||
        !Number.isFinite(value.expires_in) ||
        value.expires_in < 0
      )
        throw new TwitchProviderError('invalid_response')
      return {
        clientId: value.client_id,
        userId: value.user_id,
        login: value.login,
        scopes,
        expiresIn: value.expires_in
      }
    },
    async revoke(accessToken) {
      const response = await request('revoke', {
        method: 'POST',
        body: new URLSearchParams({ client_id: config.clientId, token: accessToken })
      })
      if (response.status !== 200 && response.status !== 400) throw new FoundationError(503)
    }
  }
}

export function getTwitchOAuthService() {
  const config = {
    clientId: process.env.NUXT_TWITCH_CLIENT_ID || '',
    clientSecret: process.env.NUXT_TWITCH_CLIENT_SECRET || '',
    redirectUri: process.env.NUXT_TWITCH_REDIRECT_URI || '',
    monitorOrigin: process.env.NUXT_MONITOR_ORIGIN || '',
    encryptionKey: process.env.NUXT_TOKEN_ENCRYPTION_KEY || '',
    keyVersion: process.env.NUXT_TOKEN_KEY_VERSION || ''
  }
  return createTwitchOAuthService(config, getFoundationRepository(), createTwitchGateway(config))
}
