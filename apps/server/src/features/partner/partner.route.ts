import { DISCORD_BOT_MAX_IDS, DISCORD_ID_PATTERN } from '@bmp/types'
import { Router } from 'express'
import { env } from '../../env.js'
import * as partnerGateway from '../../infrastructure/gateways/partner.gateway.js'
import { requireSharedKey } from '../../middleware/require-shared-key.js'
import { AppError } from '../../shared/utils/errors.js'
import { hashProviderId } from '../../shared/utils/hash.js'

// Read-only lookups for community sites that know players by Discord id (Team
// Tour), guarded by PARTNER_API_KEY. Under /api because nginx does not expose
// /internal.

export type PartnerReads = Pick<
	typeof partnerGateway,
	'playerIdsByHash' | 'betaStandingsByHash'
>

export function createPartnerRouter(reads: PartnerReads = partnerGateway) {
	const router = Router()
	router.use(requireSharedKey(() => env.PARTNER_API_KEY))

	// {discordIds} -> each id's account (null = Discord not linked) and Beta
	// Season standings. Current ratings are on /api/stats/players/:id.
	router.post('/discord-players', async (req, res, next) => {
		try {
			const discordIds: unknown = req.body?.discordIds
			if (
				!Array.isArray(discordIds) ||
				discordIds.length > DISCORD_BOT_MAX_IDS ||
				!discordIds.every(
					(id) => typeof id === 'string' && DISCORD_ID_PATTERN.test(id),
				)
			)
				throw new AppError('Bad discordIds', 400)

			const hashOf = new Map<string, string>(
				discordIds.map((id) => [id, hashProviderId(id)]),
			)
			const hashes = [...hashOf.values()]
			const [playerIds, standings] = await Promise.all([
				reads.playerIdsByHash(hashes),
				reads.betaStandingsByHash(hashes),
			])
			res.json({
				players: Object.fromEntries(
					[...hashOf].map(([discordId, hash]) => [
						discordId,
						{
							playerId: playerIds.get(hash) ?? null,
							betaStandings: standings.get(hash) ?? [],
						},
					]),
				),
			})
		} catch (err) {
			next(err)
		}
	})

	return router
}
