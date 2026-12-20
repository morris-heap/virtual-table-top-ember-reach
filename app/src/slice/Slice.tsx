// The one-device slices (VTTER-133, VTTER-155): which screen plays which GameSet. Game names stay in this folder.

import type { Auth } from '../auth/useAuth.ts'
import EmberreachSlice from './EmberreachSlice.tsx'
import FissionbreakSlice from './FissionbreakSlice.tsx'

const SCREENS: Record<string, typeof FissionbreakSlice> = { fissionbreak: FissionbreakSlice, emberreach: EmberreachSlice }

export default function Slice({ gameSet, auth }: { gameSet: string; auth: Auth }) {
  const Screen = SCREENS[gameSet]
  return Screen ? <Screen auth={auth} /> : null
}
