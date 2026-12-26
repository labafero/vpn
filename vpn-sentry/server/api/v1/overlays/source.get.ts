import { defineEventHandler, getHeader } from 'h3'
import { privateResponse } from '../../../utils/api-error'
import { resolveObsSource } from '../../../utils/obs-overlay'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    const { ownerId, editorial } = await resolveObsSource(getHeader(event, 'x-vpn-overlay-key'))
    return { broadcasterId: editorial ? ownerId : null }
  })
)
