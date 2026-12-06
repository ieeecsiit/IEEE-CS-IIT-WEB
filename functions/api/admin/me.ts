import type { AdminContext } from "../../_lib/env";
import { json } from "../../_lib/http";

/** GET /api/admin/me: who is signed in and whether they're a super admin. */
export const onRequestGet = ({ data }: AdminContext) =>
  json({ email: data.actor.email, name: data.actor.name, isSuper: data.actor.isSuper, teams: data.actor.teams, canEditSite: data.actor.canEditSite });
