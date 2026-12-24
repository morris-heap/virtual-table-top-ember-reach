### 2026-12-24 — The Mythos tab lists each Mythos with its Sagas (VTTER-341)

**In short:** Rules unchanged. The Adventures section has tabs, and the Mythos one shows every Mythos you have with the Sagas set in it, then the ones friends shared.

**Decision:** Product rules for the companion app.

1. **Tabs** across the top of the Adventures section: Adventures and Mythos. Sagas gets its own tab between them with its page (VTTER-319).
2. **The Mythos tab** shows each Mythos once: a picture of the map in it that changed last, its name and summary, how many Sagas,
   adventures, maps and entries it has, who can read it, and its Sagas with their levels. *New Saga here* starts one in that Mythos and
   its game.
3. **A Mythos may now be shown with its Sagas.** This amends point 2 of [Mythos](2026-12-18-mythos.md): the link is still stored only on the
   Saga (and the map), pointing up. The list is worked out on each read.
4. **A friend sees only what that friend shared:** shared Mythoi, the shared Sagas in them, and a count of the adventures they may read. The API
   leaves the rest out, and nothing says that anything is missing. A friend's maps are never shared, so there is no picture and no map count.
5. **A Mythos is a world or a universe**, "depending on how big you want to create it" (Cameron, 2026-12-23). The app doesn't call it only a world.

**Why:** Authors asked to see what is set in each Mythos, and the list was a section in the middle of the Adventures page.

**Affects:** app/ (Mythos tab, Adventures page, Saga, Mythos and friend's Mythos screens), api/ (`GET /mythos?shelf=1`, `GET /mythos/friends`),
[ADR 0019](../adr/0019-mythos.md). No rules text.
