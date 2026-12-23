import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import type { BetaPlayerStanding } from '../../contracts/IBetaSeasons.js'
import { db } from '../db/index.js'
import { betaSeasonStandings, betaSeasons, players } from '../db/schema.js'

// Reads for the partner lookup (features/partner).

type PartnerStanding = Omit<BetaPlayerStanding, 'boardSize'>

/** Live account id per Discord id hash. */
export async function playerIdsByHash(
	hashes: string[],
): Promise<Map<string, string>> {
	if (hashes.length === 0) return new Map()
	const rows = await db
		.select({ id: players.id, hash: players.discordIdHash })
		.from(players)
		.where(
			and(inArray(players.discordIdHash, hashes), isNull(players.deletedAt)),
		)
	const byHash = new Map<string, string>()
	for (const row of rows) if (row.hash) byHash.set(row.hash, row.id)
	return byHash
}

/** Beta Season standings per Discord id hash, newest season first. */
export async function betaStandingsByHash(
	hashes: string[],
): Promise<Map<string, PartnerStanding[]>> {
	if (hashes.length === 0) return new Map()
	const s = betaSeasonStandings
	const rows = await db
		.select({
			hash: s.discordIdHash,
			season: s.season,
			seasonName: betaSeasons.name,
			modId: s.modId,
			gameMode: s.gameMode,
			rank: s.rank,
			rating: s.rating,
			peakRating: s.peakRating,
			wins: s.wins,
			losses: s.losses,
			gamesPlayed: s.gamesPlayed,
		})
		.from(s)
		.innerJoin(betaSeasons, eq(betaSeasons.number, s.season))
		.where(inArray(s.discordIdHash, hashes))
		.orderBy(desc(s.season), desc(s.gamesPlayed))
	const byHash = new Map<string, PartnerStanding[]>()
	for (const { hash, ...standing } of rows) {
		const list = byHash.get(hash)
		if (list) list.push(standing)
		else byHash.set(hash, [standing])
	}
	return byHash
}
