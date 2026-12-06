import { io } from 'socket.io-client'

let socket = null

// 课堂页面同时需要考勤推送与互动消息，复用同一条连接，避免重复握手
export function getSocket() {
  if (!socket) socket = io()
  return socket
}

export function releaseSocket() {
  if (!socket) return
  socket.disconnect()
  socket = null
}
