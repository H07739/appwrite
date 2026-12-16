import { useEffect, useRef, useState } from 'react'
import type { Client } from '@appwrite.io/console'
import {
  conversationPath,
  supportApi,
  type SupportCall,
  type SupportMedia,
} from './api'

async function localDescription(
  peer: RTCPeerConnection,
  description: RTCSessionDescriptionInit,
) {
  await peer.setLocalDescription(description)
  if (peer.iceGatheringState !== 'complete') {
    await new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timeout)
        peer.removeEventListener('icegatheringstatechange', check)
        resolve()
      }
      const check = () => {
        if (
          peer.iceGatheringState === 'complete' ||
          peer.signalingState === 'closed'
        )
          finish()
      }
      const timeout = setTimeout(finish, 8000)
      peer.addEventListener('icegatheringstatechange', check)
      check()
    })
  }
  const sdp = peer.localDescription?.sdp
  if (!sdp || peer.signalingState === 'closed')
    throw new Error('WebRTC could not start the call.')
  return sdp
}

export function useSupportCall(
  client: Client,
  room: string,
  iceServers: RTCIceServer[],
  call: SupportCall | null,
  refresh: () => Promise<unknown>,
) {
  const peer = useRef<RTCPeerConnection | null>(null)
  const tracks = useRef<MediaStream | null>(null)
  const activeId = useRef<string | null>(null)
  const mounted = useRef(true)
  const answering = useRef(false)
  const [local, setLocal] = useState<MediaStream | null>(null)
  const [remote, setRemote] = useState<MediaStream | null>(null)
  const [connected, setConnected] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const path = conversationPath(room) + '/call'

  const change = (
    operation: 'invite' | 'answer' | 'end',
    data: { callId?: string; sdp?: string; media?: SupportMedia },
  ) =>
    supportApi<{ call: SupportCall | null }>(client, 'patch', path, {
      ...data,
      operation,
    })

  const close = () => {
    const current = peer.current
    peer.current = null
    current?.close()
    tracks.current?.getTracks().forEach((track) => track.stop())
    tracks.current = null
    activeId.current = null
    answering.current = false
    if (mounted.current) {
      setLocal(null)
      setRemote(null)
      setConnected(false)
    }
  }

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      const id = activeId.current
      close()
      if (id)
        void supportApi(client, 'patch', path, {
          operation: 'end',
          callId: id,
        }).catch(() => {})
    }
  }, [client, path])

  useEffect(() => {
    const current = peer.current
    if (!current || !activeId.current || pending) return
    if (!call || activeId.current !== call.id) {
      close()
      return
    }
    if (
      call.answer &&
      current.signalingState === 'have-local-offer' &&
      !answering.current
    ) {
      answering.current = true
      void current
        .setRemoteDescription({ type: 'answer', sdp: call.answer })
        .catch(() => {
          if (mounted.current) setError('The call could not connect.')
          const id = activeId.current
          close()
          if (id) void change('end', { callId: id }).catch(() => {})
        })
    }
  }, [call, pending])

  async function prepare(media: SupportMedia) {
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
      throw new Error(
        'Open support over HTTPS in a browser with microphone and camera access.',
      )
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: media === 'video',
    })
    if (!mounted.current) {
      stream.getTracks().forEach((track) => track.stop())
      throw new Error('The conversation was closed.')
    }
    tracks.current = stream
    setLocal(stream)
    const connection = new RTCPeerConnection({ iceServers })
    peer.current = connection
    connection.ontrack = (event) => {
      if (mounted.current && peer.current === connection)
        setRemote(event.streams[0] ?? new MediaStream([event.track]))
    }
    connection.onconnectionstatechange = () => {
      if (!mounted.current || peer.current !== connection) return
      setConnected(connection.connectionState === 'connected')
      if (connection.connectionState === 'failed') {
        setError('The call could not connect.')
        const id = activeId.current
        close()
        if (id)
          void change('end', { callId: id })
            .then(refresh)
            .catch(() => {})
      }
    }
    stream.getTracks().forEach((track) => connection.addTrack(track, stream))
    return connection
  }

  async function start(media: SupportMedia, incoming?: SupportCall) {
    setPending(true)
    setError('')
    try {
      const connection = await prepare(media)
      if (incoming) {
        await connection.setRemoteDescription({
          type: 'offer',
          sdp: incoming.offer,
        })
        const sdp = await localDescription(
          connection,
          await connection.createAnswer(),
        )
        const result = await change('answer', { callId: incoming.id, sdp })
        activeId.current = result.call?.id ?? null
      } else {
        const sdp = await localDescription(
          connection,
          await connection.createOffer(),
        )
        const result = await change('invite', { media, sdp })
        activeId.current = result.call?.id ?? null
      }
      if (!mounted.current) {
        const id = activeId.current
        close()
        if (id) void change('end', { callId: id }).catch(() => {})
        return
      }
      await refresh()
    } catch (cause) {
      close()
      if (mounted.current)
        setError(
          cause instanceof Error
            ? cause.message
            : 'The call could not connect.',
        )
    } finally {
      if (mounted.current) setPending(false)
    }
  }

  async function hangUp() {
    const id = activeId.current ?? call?.id
    if (!id) return
    setPending(true)
    setError('')
    close()
    try {
      await change('end', { callId: id })
      await refresh()
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'The call could not end.',
      )
    } finally {
      setPending(false)
    }
  }

  return { local, remote, connected, pending, error, start, hangUp }
}
