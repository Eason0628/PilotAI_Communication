class PilotSocketService {
  constructor() {
    this.socket = null
    this.currentUrl = ''
    this.messageListeners = new Set()
    this.stateListeners = new Set()
    this.state = 'DISCONNECTED'
    this.connectPromise = null
    this.pendingConnectReject = null
  }

  get connectionState() {
    return this.state
  }

  get isOpen() {
    return this.socket?.readyState === WebSocket.OPEN
  }

  get isConnecting() {
    return this.socket?.readyState === WebSocket.CONNECTING
  }

  subscribeMessage(listener) {
    this.messageListeners.add(listener)
    return () => this.messageListeners.delete(listener)
  }

  subscribeState(listener) {
    this.stateListeners.add(listener)
    listener(this.state)
    return () => this.stateListeners.delete(listener)
  }

  setState(state) {
    if (this.state === state) {
      return
    }

    this.state = state
    this.stateListeners.forEach((listener) => listener(state))
  }

  async connect(url) {
    if (this.isOpen && this.currentUrl === url) {
      return
    }

    // 同一地址正在连接时，复用同一个 Promise。
    // 避免页面和登录弹窗同时触发 connect，互相 close 对方的连接。
    if (this.connectPromise && this.currentUrl === url) {
      return this.connectPromise
    }

    this.close(false)
    this.currentUrl = url
    this.setState('CONNECTING')

    const socket = new WebSocket(url)
    this.socket = socket

    const currentConnectPromise = new Promise((resolve, reject) => {
      let settled = false
      let authenticationGraceTimer

      const resolveOnce = () => {
        if (settled) {
          return
        }

        settled = true
        this.pendingConnectReject = null
        resolve()
      }

      const rejectOnce = (error) => {
        if (settled) {
          return
        }

        settled = true
        this.pendingConnectReject = null
        reject(error)
      }

      this.pendingConnectReject = rejectOnce

      socket.onopen = () => {
        // 只允许当前 socket 改变全局状态。
        if (this.socket !== socket) {
          return
        }

        /**
         * onopen 只说明 WebSocket 握手建立。
         * 当前服务端没有 connection.ready/auth.success 消息，
         * 所以保留短暂观察窗口，防止 Token 错误后立即断开。
         */
        authenticationGraceTimer = window.setTimeout(() => {
          if (
            this.socket === socket &&
            socket.readyState === WebSocket.OPEN
          ) {
            this.setState('CONNECTED')
            resolveOnce()
          }
        }, 600)
      }

      socket.onmessage = (event) => {
        if (this.socket !== socket) {
          return
        }

        try {
          const parsed = JSON.parse(String(event.data))
          this.messageListeners.forEach((listener) => listener(parsed))
        } catch {
          console.warn('收到无法解析的 WebSocket 消息。')
        }
      }

      socket.onerror = () => {
        if (this.socket !== socket) {
          return
        }

        rejectOnce(new Error('WebSocket 连接发生错误。'))
      }

      socket.onclose = (event) => {
        if (authenticationGraceTimer) {
          window.clearTimeout(authenticationGraceTimer)
        }

        // 被新连接替换的旧 socket，不允许把新连接状态改成 DISCONNECTED。
        if (this.socket !== socket) {
          return
        }

        this.socket = null
        this.setState('DISCONNECTED')

        console.warn('PilotAI WebSocket 已断开。', {
          code: event.code,
          reason: event.reason || '服务端未提供原因',
          wasClean: event.wasClean,
        })

        if (!settled) {
          rejectOnce(
            new Error(
              `WebSocket 连接已断开（code=${event.code}）。请检查 Token、IP 和端口。`,
            ),
          )
        }
      }
    })

    this.connectPromise = currentConnectPromise

    try {
      await currentConnectPromise
    } finally {
      if (this.connectPromise === currentConnectPromise) {
        this.connectPromise = null
      }
    }
  }

  send(payload) {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      throw new Error('WebSocket 尚未连接。')
    }

    this.socket.send(JSON.stringify(payload))
  }

  /**
   * @param {boolean} notify 是否向订阅者发送 DISCONNECTED 状态
   */
  close(notify = true) {
    const socket = this.socket
    this.socket = null
    this.currentUrl = ''

    if (this.pendingConnectReject) {
      const rejectPending = this.pendingConnectReject
      this.pendingConnectReject = null
      rejectPending(new Error('WebSocket 连接已取消。'))
    }

    if (socket) {
      socket.onopen = null
      socket.onmessage = null
      socket.onerror = null
      socket.onclose = null

      if (
        socket.readyState === WebSocket.OPEN ||
        socket.readyState === WebSocket.CONNECTING
      ) {
        socket.close(1000, 'client close')
      }
    }

    if (notify) {
      this.setState('DISCONNECTED')
    }
  }
}

export const pilotSocket = new PilotSocketService()
