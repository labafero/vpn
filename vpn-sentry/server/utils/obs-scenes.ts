import type { components } from '@vpn/contracts'
import { FoundationError } from './api-error'
import { requireMonitoringUuid } from './monitoring-validation'
import { getFoundationDatabase } from './private-database'
import type { ObsAgentIdentity } from './obs-agent-credentials'

type Report = components['schemas']['ObsReport']
type State = components['schemas']['ObsRemoteState']
type Switch = components['schemas']['ObsSwitch']

function uuid(value: unknown) {
  return requireMonitoringUuid(typeof value === 'string' ? value : undefined)
}

export async function syncScenes(agent: ObsAgentIdentity, report: Report) {
  const instance = uuid(report?.instanceId)
  const sql = getFoundationDatabase()
  if (!Array.isArray(report.scenes) || report.scenes.length > 200) throw new FoundationError(400)
  const ids = new Set<string>()
  const scenes = report.scenes.map((scene) => {
    const id = uuid(scene?.id)
    if (
      ids.has(id) ||
      typeof scene.name !== 'string' ||
      !scene.name.trim() ||
      scene.name.length > 256 ||
      scene.name.includes('\0')
    )
      throw new FoundationError(400)
    ids.add(id)
    return { id, name: scene.name }
  })
  if (report.activeId !== null && !ids.has(report.activeId)) throw new FoundationError(400)
  if (!scenes.length) {
    await sql`DELETE FROM private.obs_scene_controls WHERE channel_id=${agent.channelId} AND instance_id=${instance}`
    return { targetId: null }
  }
  const [result] = await sql<{ targetId: string | null }[]>`
    INSERT INTO private.obs_scene_controls AS current_state (channel_id,instance_id,scenes,active_id)
    SELECT a.channel_id,${instance},${sql.json(scenes)},${report.activeId}
    FROM private.obs_agent_credentials a
    JOIN public.channels c ON c.id=a.channel_id AND c.owner_id=a.user_id
    JOIN public.provider_connections pc ON pc.id=c.connection_id
    WHERE a.channel_id=${agent.channelId} AND a.user_id=${agent.userId}
      AND a.source_session_id=${agent.sourceSessionId} AND pc.status='connected'
    ON CONFLICT(channel_id) DO UPDATE SET
      instance_id=EXCLUDED.instance_id, scenes=EXCLUDED.scenes, active_id=EXCLUDED.active_id,
      last_seen=now(),
      target_id=CASE WHEN current_state.instance_id=EXCLUDED.instance_id
        AND current_state.deadline>now() AND current_state.target_id IS DISTINCT FROM EXCLUDED.active_id
        AND EXCLUDED.scenes @> jsonb_build_array(jsonb_build_object('id',current_state.target_id))
        THEN current_state.target_id END
    RETURNING target_id AS "targetId"
  `
  if (!result) throw new FoundationError(403)
  return result
}

export async function remoteScenes(ownerId: string): Promise<State> {
  const sql = getFoundationDatabase()
  const [row] = await sql<State[]>`
    SELECT s.instance_id AS "instanceId", s.scenes, s.active_id AS "activeId",
      CASE WHEN s.deadline>now() THEN s.target_id END AS "targetId"
    FROM private.obs_scene_controls s
    JOIN public.channels c ON c.id=s.channel_id
    JOIN public.provider_connections pc ON pc.id=c.connection_id
    WHERE c.owner_id=${ownerId} AND pc.status='connected' AND s.last_seen>now()-interval '6 seconds'
    ORDER BY s.last_seen DESC LIMIT 1
  `
  return row ?? { instanceId: null, scenes: [], activeId: null, targetId: null }
}

export async function switchScene(ownerId: string, request: Switch) {
  const instance = uuid(request?.instanceId)
  const target = uuid(request?.targetId)
  const sql = getFoundationDatabase()
  const [row] = await sql`
    UPDATE private.obs_scene_controls s SET target_id=${target},deadline=now()+interval '4 seconds'
    FROM public.channels c JOIN public.provider_connections pc ON pc.id=c.connection_id
    WHERE s.channel_id=c.id AND c.owner_id=${ownerId} AND pc.status='connected'
      AND s.instance_id=${instance} AND s.last_seen>now()-interval '6 seconds'
      AND s.scenes @> jsonb_build_array(jsonb_build_object('id',${target}::text))
    RETURNING s.channel_id
  `
  if (!row) throw new FoundationError(409)
  return remoteScenes(ownerId)
}
