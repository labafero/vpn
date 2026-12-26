import { defineEventHandler } from 'h3'
import { overlayRequest } from '../../utils/overlay-request'

export default defineEventHandler((event) => overlayRequest(event, 'source'))
