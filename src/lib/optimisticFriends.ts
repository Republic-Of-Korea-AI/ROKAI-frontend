import { useSyncExternalStore } from 'react'
import { api } from './api'

export type Friendship = 'NONE' | 'OUTGOING' | 'INCOMING' | 'FRIEND'
export type FriendAction = 'request' | 'cancel' | 'accept' | 'decline' | 'remove'
export type FriendPerson = { id: string; nickname: string; avatarUrl: string | null }
export type FriendChange = {
  person: FriendPerson
  state: Friendship
  confirmed: Friendship
  pending: boolean
  error: string
  retryAction: FriendAction
  version: number
}
const empty: ReadonlyMap<string, FriendChange> = new Map()
let snapshot = empty
let owner: string | undefined
let epoch = 0
let version = 0
const listeners = new Set<() => void>()
const queues = new Map<string, FriendAction[]>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
function publish(id: string, value: FriendChange) {
  const before = snapshot.get(id)?.state ?? value.confirmed
  const delta = Number(value.state === 'FRIEND') - Number(before === 'FRIEND')
  snapshot = new Map(snapshot).set(id, value)
  listeners.forEach((listener) => listener())
  if (delta && typeof window !== 'undefined')
    window.dispatchEvent(
      new CustomEvent('rokai-friend-count-changed', { detail: { userId: owner, delta } }),
    )
}
export function identifyFriendSession(userId?: string) {
  if (owner === userId) return
  owner = userId
  epoch++
  queues.clear()
  snapshot = empty
  listeners.forEach((listener) => listener())
}
if (typeof window !== 'undefined') {
  window.addEventListener('rokai-session-invalid', () => identifyFriendSession())
  window.addEventListener('beforeunload', (event) => {
    if (![...snapshot.values()].some((change) => change.pending)) return
    event.preventDefault()
    event.returnValue = ''
  })
}

export function useFriendChanges(userId?: string) {
  const changes = useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => empty,
  )
  return userId && userId === owner ? changes : empty
}
export const friendVersion = () => version
// Only a read started after the write completed may supersede its optimistic overlay.
export function reconcileFriend(
  userId: string | undefined,
  id: string,
  readVersion: number,
  observed: Friendship,
) {
  const change = snapshot.get(id)
  if (userId !== owner || !change || change.pending || change.error || change.version > readVersion)
    return
  if (change.state !== observed)
    publish(id, { ...change, state: observed, confirmed: observed, version: ++version })
}
export const nextFriendship = (action: FriendAction): Friendship =>
  action === 'request' ? 'OUTGOING' : action === 'accept' ? 'FRIEND' : 'NONE'

function settled(id: string, started: number): Promise<boolean> {
  return new Promise((resolve) => {
    const stop = subscribe(() => {
      const current = snapshot.get(id)
      if (epoch !== started || !current?.pending) {
        stop()
        resolve(epoch === started && !!current && !current.error)
      }
    })
  })
}
export function changeFriend(
  userId: string,
  person: FriendPerson,
  action: FriendAction,
  initial: Friendship,
) {
  if (owner !== userId || person.id === userId) return Promise.resolve(false)
  const existing = snapshot.get(person.id)
  const queue = queues.get(person.id)
  // Repeated events for the same visible state must not duplicate writes.
  if (queue?.at(-1) === action) return settled(person.id, epoch)
  publish(person.id, {
    person,
    state: nextFriendship(action),
    confirmed: existing?.confirmed ?? initial,
    pending: true,
    error: '',
    retryAction: action,
    version: ++version,
  })
  const completion = settled(person.id, epoch)
  if (queue) {
    if (
      ['request', 'cancel'].includes(action) &&
      queue.every((item) => ['request', 'cancel'].includes(item))
    ) {
      // Preserve the in-flight write, then send only the latest requested state.
      queue.splice(1)
      if (action !== queue[0]) queue.push(action)
    } else queue.push(action)
    return completion
  }
  const actions = [action]
  queues.set(person.id, actions)
  const started = epoch
  let conversationsChanged = false
  // Yield to React before starting I/O; no artificial delay is added to delivery.
  void Promise.resolve().then(async () => {
    while (actions.length && epoch === started) {
      const currentAction = actions[0]
      try {
        const result = await api<{ friendship: Friendship }>(`/profiles/${person.id}/friend`, {
          method: 'PUT',
          body: { action: currentAction },
          isCurrent: () => epoch === started,
        })
        if (epoch !== started) return
        conversationsChanged ||= currentAction === 'accept' || currentAction === 'remove'
        actions.shift()
        const current = snapshot.get(person.id)!
        const confirmed = result.friendship ?? nextFriendship(currentAction)
        publish(person.id, {
          ...current,
          confirmed,
          state: actions.length ? current.state : confirmed,
          pending: actions.length > 0,
          version: ++version,
        })
      } catch (error) {
        if (epoch !== started) return
        const current = snapshot.get(person.id)!
        publish(person.id, {
          ...current,
          state: current.confirmed,
          pending: false,
          error: (error as Error).message,
          retryAction: current.retryAction,
          version: ++version,
        })
        actions.length = 0
      }
    }
    if (epoch === started) {
      queues.delete(person.id)
      if (conversationsChanged) window.dispatchEvent(new Event('rokai-friends-updated'))
    }
  })
  return completion
}
export function dismissFriendError(id: string) {
  const current = snapshot.get(id)
  if (current) publish(id, { ...current, error: '' })
}
