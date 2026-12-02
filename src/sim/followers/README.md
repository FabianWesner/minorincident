# Followers

One follower controller (`controller.ts`, `Followers.ts`) for everybody who follows someone: survivors (a level's
`LevelFollowerHooks.plan` or the shared band), the companion, hero escorts, defending survivors and armed allies.

## The rule: follow moves are plans, scripted walks are moves

- A **follow move** keeps a body placed relative to a leader (the courier, or an ally squad's leader) tick after tick:
  formation slots on the courier trail or rows, the shared survivor band, the companion's band/lead/shoulder, the ally
  squad band (`squad.ts`), an escort's or a defender's run to the courier. It is a `FollowPlan` run by
  `Followers.follow` (level plans, shared band) or `Followers.run` (owners: companion follow, hide, contact yield and
  fetch, escorts, defence, ally squad). The controller owns slot, pace (one `PaceRule`), reactions and the walk.
- A **scripted walk** goes to an authored or one-off point and ends there: story beats (L1 firefighter, L9 Rosa and the
  corgi, L8 keeper/guards/Hale), boarding (`vehicles/Boarding.ts`), a survivor fetching a supply pack, a civilian's
  vehicle yield, an ally's run order (`AllyState.run`), firing-position steps and combat moves. Its owner calls
  `Followers.move(e, target, speed, route, stop, budget, nav)` directly: the one follower walk (goal selection,
  route policy, steering core). It never computes a slot or a pace rule of its own.

A new follower behaviour that tracks a leader is a plan field (data) on `FollowPlan`, never a new `move` loop in a level.

## Courier trail

`Followers.observeCourier` records the one courier trail (`CourierTrail`, per `LevelRules.followers.trail`) once per
tick before any follower moves. The companion reads all of it (`ahead`, the escort shoulder). Trail formations read a
window (`ControllerParts.window`): the trail from where the courier stood when a trail formation first ran; the window
starts over when she moved more than `resetM` from where she stood the last time one ran (a formation that resumes
after a ride or a scripted stretch starts fresh, as one walking with her continues). A level checkpoint keeps the
window (`trailSnapshot` / `restoreTrail`).
