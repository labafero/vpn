import { describe, expect, test } from 'vitest'
import { resolveAuthReturnTarget } from '../app/utils/auth-actions'

describe('auth return target endpoint policy', () => {
  const site = 'https://vpn.labafero.com'

  test.each([
    '/monitor/clips?tab=clips',
    '/news/pautas',
    '/admin',
    '/admin/frases',
    '/news/equipe',
    '/monitor/agente/conectar?port=1234&state=test'
  ])('preserves local destination %s', (path) => {
    expect(resolveAuthReturnTarget(site + path, site)).toBe(site + path)
  })

  test.each([
    'https://vpn-monitor.labafero.com/conexao',
    'https://vpn-news.labafero.com/redacao',
    'https://attacker.example/path',
    '//attacker.example/path',
    undefined
  ])('uses the site root for %s', (target) => {
    expect(resolveAuthReturnTarget(target, site)).toBe(site + '/')
  })

  test.each(['http://localhost:3000', 'https://preview.example'])('keeps login on %s', (origin) => {
    expect(resolveAuthReturnTarget(site + '/admin', origin)).toBe(origin + '/')
    expect(resolveAuthReturnTarget(origin + '/news', origin)).toBe(origin + '/news')
  })
})
