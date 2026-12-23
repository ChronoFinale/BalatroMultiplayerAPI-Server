import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from '../../env.js'
import {
	type PartnerReads,
	createPartnerRouter,
} from '../../features/partner/partner.route.js'
import { errorHandler } from '../../middleware/errorHandler.js'
import { hashProviderId } from '../../shared/utils/hash.js'

const KEY = 'partner-key'
const LINKED = '111111111111111111'
const LEGACY_ONLY = '222222222222222222'
const UNKNOWN = '333333333333333333'
const STANDING = {
	season: 7,
	seasonName: 'Beta Season 7',
	modId: 'MultiplayerPvP',
	gameMode: 'ranked:pvp_ranked_expanded',
	rank: 12,
	rating: 640.5,
	peakRating: 701,
	wins: 30,
	losses: 20,
	gamesPlayed: 50,
}

function setup() {
	const reads = {
		playerIdsByHash: vi.fn<PartnerReads['playerIdsByHash']>(
			async () => new Map([[hashProviderId(LINKED), 'p-linked']]),
		),
		betaStandingsByHash: vi.fn<PartnerReads['betaStandingsByHash']>(
			async () =>
				new Map([
					[hashProviderId(LINKED), [STANDING]],
					[hashProviderId(LEGACY_ONLY), [STANDING]],
				]),
		),
	}
	const app = express()
	app.use(express.json())
	app.use('/api/partner', createPartnerRouter(reads))
	app.use(errorHandler)
	const post = (body: object, key = KEY) =>
		request(app)
			.post('/api/partner/discord-players')
			.set('X-BMP-Internal-Key', key)
			.send(body)
	return { reads, post }
}

describe('/api/partner/discord-players', () => {
	const original = env.PARTNER_API_KEY
	beforeEach(() => {
		env.PARTNER_API_KEY = KEY
	})
	afterEach(() => {
		env.PARTNER_API_KEY = original
	})

	it('refuses everything with no key configured, and a wrong key', async () => {
		const { reads, post } = setup()
		expect((await post({ discordIds: [LINKED] }, 'wrong')).status).toBe(403)
		env.PARTNER_API_KEY = ''
		expect((await post({ discordIds: [LINKED] }, '')).status).toBe(401)
		expect(reads.playerIdsByHash).not.toHaveBeenCalled()
	})

	it('rejects bad ids and too many ids', async () => {
		const { reads, post } = setup()
		for (const discordIds of [
			undefined,
			LINKED,
			['abc'],
			[Number(LINKED)],
			Array(1001).fill(LINKED),
		])
			expect((await post({ discordIds })).status).toBe(400)
		expect(reads.playerIdsByHash).not.toHaveBeenCalled()
	})

	it('returns the account and Beta Seasons, with history for unlinked ids', async () => {
		const { post } = setup()
		const res = await post({ discordIds: [LINKED, LEGACY_ONLY, UNKNOWN] })
		expect(res.status).toBe(200)
		expect(res.body).toEqual({
			players: {
				[LINKED]: { playerId: 'p-linked', betaStandings: [STANDING] },
				[LEGACY_ONLY]: { playerId: null, betaStandings: [STANDING] },
				[UNKNOWN]: { playerId: null, betaStandings: [] },
			},
		})
	})
})
