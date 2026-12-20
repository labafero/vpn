import { test, expect } from 'vitest'
import { edition } from '../edition'

test('editions have independent defaults and expose no credentials', () => {
  const other = edition({
    NUXT_PUBLIC_EDITION_NAME: 'Outra Cidade',
    NUXT_PUBLIC_EDITION_COLOR: 'blue',
    NUXT_PRIVATE_DATABASE_URL: 'private'
  })
  expect(other).toEqual({ name: 'Outra Cidade', color: 'blue' })
  expect(edition({})).toEqual({ name: 'VPN Jornal', color: 'red' })
})
