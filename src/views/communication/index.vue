<template>
    <div class="pilot-shell">
        <aside v-if="!sidebarCollapsed" class="session-sidebar">
            <div class="brand-row">
                <div class="brand">
                    <strong>PilotAI</strong>
                    <span class="online-dot" :class="{ online: socketState === 'CONNECTED' }" />
                </div>

                <a-tooltip title="收起历史会话">
                    <button class="icon-button small sidebar-toggle-button" aria-label="收起历史会话"
                        @click="toggleSidebar">
                        <ArrowLeftOutlined />
                    </button>
                </a-tooltip>
            </div>

            <a-button block class="new-chat-button" :loading="creatingSession" :disabled="creatingSession"
                @click="handleNewConversation">
                <template #icon>
                    <PlusOutlined />
                </template>
                <span>新建对话</span>
            </a-button>

            <!-- 今天和最近共用一个滚动区，避免出现两个嵌套滚动条。 -->
            <div class="session-scroll">
                <a-spin :spinning="sessionListLoading">
                    <section class="session-group">
                        <h3>今天</h3>

                        <button v-for="session in todaySessions" :key="session.session_key" class="session-item" :class="{
                            active:
                                session.session_key === activeSessionKey,
                        }" @click="selectSession(session.session_key)">
                            <span class="session-title">
                                {{ session.title || '未命名会话' }}
                            </span>
                            <span class="session-meta">
                                {{ formatSessionTime(session.updated_at) }}
                            </span>
                        </button>

                        <div v-if="!sessionListLoading && todaySessions.length === 0" class="empty-group">
                            暂无会话
                        </div>
                    </section>

                    <section class="session-group recent-group">
                        <h3>最近</h3>

                        <button v-for="session in recentSessions" :key="session.session_key" class="session-item"
                            :class="{
                                active:
                                    session.session_key === activeSessionKey,
                            }" @click="selectSession(session.session_key)">
                            <span class="session-title">
                                {{ session.title || '未命名会话' }}
                            </span>
                            <span class="session-meta">
                                {{ formatSessionTime(session.updated_at) }}
                            </span>
                        </button>

                        <div v-if="!sessionListLoading && recentSessions.length === 0" class="empty-group">
                            暂无会话
                        </div>
                    </section>
                </a-spin>
            </div>

            <div class="sidebar-footer">
                <span class="connection-label">
                    {{
                        socketState === 'CONNECTED'
                            ? '已连接'
                            : socketState === 'CONNECTING'
                                ? '连接中'
                                : '未连接'
                    }}
                </span>

                <a-tooltip title="连接设置">
                    <button class="icon-button settings-button" @click="openLogin(false)">
                        <SettingOutlined />
                    </button>
                </a-tooltip>
            </div>
        </aside>

        <main class="chat-panel">
            <header class="chat-header">
                <a-tooltip v-if="sidebarCollapsed" title="展开历史会话">
                    <button class="icon-button small chat-header-sidebar-toggle" aria-label="展开历史会话"
                        @click="toggleSidebar">
                        <ArrowRightOutlined />
                    </button>
                </a-tooltip>

                <div class="chat-header-content">
                    <div class="chat-title">
                        {{
                            isNewSessionDraft
                                ? '新对话'
                                : currentSession?.title || 'PilotAI'
                        }}
                    </div>
                    <div class="chat-subtitle">
                        {{
                            sessionStatus === 'RUNNING'
                                ? 'AI 正在处理...'
                                : socketState === 'CONNECTED'
                                    ? '服务已连接'
                                    : '服务未连接'
                        }}
                    </div>
                </div>
            </header>

            <div ref="messageListRef" class="message-list" @scroll="handleMessageScroll">
                <a-spin :spinning="detailLoading">
                    <div v-if="messages.length === 0 && !detailLoading" class="welcome-state">
                        <div class="welcome-icon">
                            <RobotOutlined />
                        </div>
                        <h2>
                            {{
                                isNewSessionDraft
                                    ? '开始一个新对话'
                                    : '你好，我是 PilotAI'
                            }}
                        </h2>
                        <p>
                            {{
                                isNewSessionDraft
                                    ? '输入你的 CAE 仿真需求，开始新的会话。'
                                    : '请选择左侧会话，或点击“新建对话”。'
                            }}
                        </p>
                    </div>

                    <div v-for="item in messages" :key="item.local_key" class="message-row" :class="item.role">
                        <a-avatar v-if="item.role === 'agent'" class="message-avatar agent-avatar">
                            <template #icon>
                                <RobotOutlined />
                            </template>
                        </a-avatar>

                        <div class="message-bubble" :class="{ failed: item.failed }">
                            <div class="message-content">
                                <div v-if="item.role === 'agent'" class="markdown-body"
                                    v-html="renderMarkdown(item.content)">
                                </div>

                                <div v-else class="plain-message-content">
                                    {{ item.content }}
                                </div>

                                <span v-if="item.streaming" class="stream-cursor" />
                            </div>

                        </div>

                        <a-avatar v-if="item.role === 'user'" class="message-avatar user-avatar">
                            <template #icon>
                                <UserOutlined />
                            </template>
                        </a-avatar>
                    </div>
                </a-spin>
            </div>

            <footer class="composer-wrapper">
                <!--
                    输入 / 时显示的 Skills / Tools 选择面板。
                    面板采用覆盖式布局，不改变聊天区域和输入栏本身的高度。
                -->
                <div v-if="capabilityPanelOpen" class="capability-picker">
                    <div class="capability-picker-header">
                        <span>Skills &amp; Tools</span>
                        <small>输入 / 选择能力</small>
                    </div>

                    <div class="capability-picker-body">
                        <div v-if="capabilitiesLoading" class="capability-state">
                            正在加载可用能力...
                        </div>

                        <div v-else-if="capabilitiesError" class="capability-state error">
                            <span>{{ capabilitiesError }}</span>
                            <button type="button" class="capability-retry" @mousedown.prevent
                                @click="loadCapabilities(true)">
                                重新加载
                            </button>
                        </div>

                        <template v-else>
                            <section v-if="filteredSkills.length" class="capability-group">
                                <div class="capability-group-title">Skills</div>

                                <button v-for="item in filteredSkills" :key="`skill-${item.name}`" type="button"
                                    class="capability-option" :class="{
                                        active: isCapabilityActive('skills', item.name),
                                        selected: isCapabilitySelected('skills', item.name),
                                    }" @mouseenter="setActiveCapability('skills', item.name)" @mousedown.prevent
                                    @click="selectCapability('skills', item)">
                                    <span class="capability-option-icon skill">
                                        <ThunderboltOutlined />
                                    </span>
                                    <span class="capability-option-name">
                                        {{ item.display_name }}
                                    </span>
                                    <span v-if="isCapabilitySelected('skills', item.name)"
                                        class="capability-selected-mark">
                                        已选择
                                    </span>
                                </button>
                            </section>

                            <section v-if="filteredTools.length" class="capability-group">
                                <div class="capability-group-title">Tools</div>

                                <button v-for="item in filteredTools" :key="`tool-${item.name}`" type="button"
                                    class="capability-option" :class="{
                                        active: isCapabilityActive('tools', item.name),
                                        selected: isCapabilitySelected('tools', item.name),
                                    }" @mouseenter="setActiveCapability('tools', item.name)" @mousedown.prevent
                                    @click="selectCapability('tools', item)">
                                    <span class="capability-option-icon tool">
                                        <ToolOutlined />
                                    </span>
                                    <span class="capability-option-name">
                                        {{ item.display_name }}
                                    </span>
                                    <span v-if="isCapabilitySelected('tools', item.name)"
                                        class="capability-selected-mark">
                                        已选择
                                    </span>
                                </button>
                            </section>

                            <div v-if="!filteredSkills.length && !filteredTools.length" class="capability-state">
                                没有匹配的 Skills 或 Tools
                            </div>
                        </template>
                    </div>
                </div>

                <div class="composer">
                    <!-- 已选择的能力以标签形式显示在输入框内部，可逐个删除。 -->
                    <div v-if="selectedCapabilities.length" class="selected-capabilities">
                        <span v-for="item in selectedCapabilities" :key="`${item.type}-${item.name}`"
                            class="selected-capability-tag">
                            <ThunderboltOutlined v-if="item.type === 'skills'" />
                            <ToolOutlined v-else />
                            <span class="selected-capability-name">
                                {{ item.display_name }}
                            </span>
                            <button type="button" class="selected-capability-remove" aria-label="删除已选择能力"
                                @mousedown.prevent @click="removeCapability(item)">
                                <CloseOutlined />
                            </button>
                        </span>
                    </div>

                    <textarea ref="composerInputRef" v-model="inputText" class="composer-input"
                        :class="{ 'has-capabilities': selectedCapabilities.length > 0 }"
                        placeholder="我是英特仿真助手，请输入 CAE 仿真需求" @input="handleComposerInput"
                        @blur="handleComposerBlur" @keydown="handleInputKeydown" />

                    <div class="composer-actions">
                        <a-tooltip title="语音功能待接入">
                            <button class="composer-icon-button" disabled>
                                <AudioOutlined />
                            </button>
                        </a-tooltip>

                        <span class="input-hint">
                            Enter 发送，Shift+Enter 换行
                        </span>

                        <!--
                            服务端确认当前会话 RUNNING 后，发送按钮位置切换为“停止生成”。
                            点击后立即禁用，直到 response.stopped / stream_end / IDLE 等结束事件到达。
                        -->
                        <a-tooltip v-if="showStopButton"
                            :title="isCurrentSessionStopPending ? '正在停止...' : '停止生成'">
                            <button class="stop-button" :disabled="isCurrentSessionStopPending"
                                @click="stopGeneration">
                                <StopOutlined />
                            </button>
                        </a-tooltip>

                        <a-tooltip v-else :title="socketState === 'CONNECTED'
                            ? '发送'
                            : '发送时将自动重新连接'
                            ">
                            <button class="send-button" :disabled="!canSend" @click="sendMessage">
                                <SendOutlined />
                            </button>
                        </a-tooltip>
                    </div>
                </div>
            </footer>
        </main>

        <PilotLoginModal v-model:open="loginModalOpen" :required="loginRequired" @connected="handleLoginConnected" />
    </div>
</template>

<script setup>
import {
    computed,
    nextTick,
    onBeforeUnmount,
    onMounted,
    ref,
} from 'vue'
import { message } from 'ant-design-vue'
import MarkdownIt from 'markdown-it'
import {
    AudioOutlined,
    PlusOutlined,
    RobotOutlined,
    SendOutlined,
    SettingOutlined,
    UserOutlined,
    ArrowLeftOutlined,
    ArrowRightOutlined,
    CloseOutlined,
    ThunderboltOutlined,
    ToolOutlined,
    StopOutlined,
} from '@ant-design/icons-vue'
import PilotLoginModal from '../../components/PilotLoginModal.vue'
import {
    createSession,
    getSessionDetail,
    getSessions,
} from '../../api/pilotai'
import apiClient, {
    isUnauthorizedError,
    restoreApiBaseUrl,
    setApiBaseUrl,
    unwrap,
} from '../../api/http'
import {
    DEFAULT_SERVICE_IP,
    DEFAULT_SERVICE_PORT,
    STORAGE_KEYS,
    buildApiBaseUrl,
    buildWsUrl,
} from '../../constants/storage'
import { pilotSocket } from '../../service/pilotSocket.js'


const markdown = new MarkdownIt({
    html: false,
    linkify: true,
    typographer: false,
    breaks: true,
})

function renderMarkdown(content) {
    if (!content) {
        return ''
    }

    return markdown.render(String(content))
}

const sessions = ref([])
const activeSessionKey = ref(null)
const messages = ref([])
const inputText = ref('')
const sessionStatus = ref('IDLE')
const socketState = ref('DISCONNECTED')
const sessionListLoading = ref(false)
const detailLoading = ref(false)
const sendingBySession = ref({})

/**
 * 停止生成状态按 session_key 隔离，支持多个会话同时运行：
 * - stoppableBySession：只有收到服务端 RUNNING 后才置为 true；
 * - stopPendingBySession：用户点击停止后立即置为 true，防止重复点击；
 * - generationMessageIdBySession：记录 response.stop 需要使用的 message_id。
 */
const stoppableBySession = ref({})
const stopPendingBySession = ref({})
const generationMessageIdBySession = ref({})
const generationRequestMessageIdBySession = ref({})

const creatingSession = ref(false)
const loginModalOpen = ref(false)
const loginRequired = ref(false)
const isNewSessionDraft = ref(false)
const messageListRef = ref(null)
const followBottom = ref(true)
const sidebarCollapsed = ref(false)

/**
 * Skills / Tools 能力选择：
 * - 第一次输入 / 时懒加载 /dp/capabilities；
 * - 当前页面生命周期内缓存能力列表；
 * - 每次 / 只选择一个能力，但可多次 / 累加多个能力；
 * - 发送消息后清空本次选择。
 */
const capabilityPanelOpen = ref(false)
const capabilitiesLoading = ref(false)
const capabilitiesLoaded = ref(false)
const capabilitiesError = ref('')
const capabilitySkills = ref([])
const capabilityTools = ref([])
const capabilitySearchText = ref('')
const activeCapabilityIndex = ref(0)
const selectedCapabilities = ref([])
const composerInputRef = ref(null)
const capabilityTriggerStart = ref(-1)
const capabilityTriggerEnd = ref(-1)

let detailRequestSequence = 0
let unsubscribeSocketMessage
let unsubscribeSocketState
let scrollFrame = 0
let createSessionPromise = null
let socketConnectPromise = null

const todaySessions = computed(() =>
    sessions.value.filter((item) => item.message_type === 1),
)

/**
 * 除 message_type=1 外均归入“最近”，避免后端新增类型后数据直接消失。
 */
const recentSessions = computed(() =>
    sessions.value.filter((item) => item.message_type !== 1),
)

const currentSession = computed(() =>
    sessions.value.find(
        (item) => item.session_key === activeSessionKey.value,
    ),
)

const isCurrentSessionSending = computed(() => {
    const sessionKey = activeSessionKey.value
    if (!sessionKey) {
        return false
    }

    return Boolean(sendingBySession.value[sessionKey])
})

const showStopButton = computed(() => {
    const sessionKey = activeSessionKey.value
    if (!sessionKey) {
        return false
    }

    return Boolean(stoppableBySession.value[sessionKey])
})

const isCurrentSessionStopPending = computed(() => {
    const sessionKey = activeSessionKey.value
    if (!sessionKey) {
        return false
    }

    return Boolean(stopPendingBySession.value[sessionKey])
})

function capabilityMatches(item) {
    const query = capabilitySearchText.value.trim().toLowerCase()
    if (!query) {
        return true
    }

    return (
        String(item.display_name ?? '').toLowerCase().includes(query) ||
        String(item.name ?? '').toLowerCase().includes(query)
    )
}

const filteredSkills = computed(() =>
    capabilitySkills.value.filter(capabilityMatches),
)

const filteredTools = computed(() =>
    capabilityTools.value.filter(capabilityMatches),
)

const flatCapabilityItems = computed(() => [
    ...filteredSkills.value.map((item) => ({
        type: 'skills',
        ...item,
    })),
    ...filteredTools.value.map((item) => ({
        type: 'tools',
        ...item,
    })),
])

const canSend = computed(() => {
    return (
        inputText.value.trim().length > 0 &&
        !isCurrentSessionSending.value &&
        !creatingSession.value
    )
})

function setSessionSending(sessionKey, isSending) {
    if (!sessionKey) {
        return
    }

    if (isSending) {
        sendingBySession.value[sessionKey] = true
        return
    }

    delete sendingBySession.value[sessionKey]
}

function setGenerationMessageId(sessionKey, messageId) {
    if (!sessionKey || !messageId) {
        return
    }

    generationMessageIdBySession.value[sessionKey] = messageId
}

function setGenerationRequestMessageId(sessionKey, messageId) {
    if (!sessionKey || !messageId) {
        return
    }

    generationRequestMessageIdBySession.value[sessionKey] = messageId
}

function isCurrentGenerationEvent(sessionKey, messageId) {
    if (!sessionKey || !messageId) {
        return true
    }

    const requestMessageId =
        generationRequestMessageIdBySession.value[sessionKey]
    const serverMessageId =
        generationMessageIdBySession.value[sessionKey]

    if (!requestMessageId && !serverMessageId) {
        return true
    }

    return (
        messageId === requestMessageId ||
        messageId === serverMessageId
    )
}

function markSessionStoppable(sessionKey, messageId) {
    if (!sessionKey) {
        return
    }

    if (messageId) {
        setGenerationMessageId(sessionKey, messageId)
    }

    stoppableBySession.value[sessionKey] = true
    delete stopPendingBySession.value[sessionKey]
}

function setStopPending(sessionKey, pending) {
    if (!sessionKey) {
        return
    }

    if (pending) {
        stopPendingBySession.value[sessionKey] = true
        return
    }

    delete stopPendingBySession.value[sessionKey]
}

function finishStreamingForSession(sessionKey, messageId = null) {
    if (!sessionKey || activeSessionKey.value !== sessionKey) {
        return
    }

    let matched = false

    if (messageId) {
        const target = messages.value.find(
            (item) => item.local_key === `agent-${messageId}`,
        )

        if (target) {
            target.streaming = false
            matched = true
        }
    }

    // response.stop 的 message_id 可能是请求消息 ID，而 Agent delta 使用的是
    // 服务端 Agent 消息 ID。没有精确匹配时，结束当前会话所有流式光标。
    if (!matched) {
        messages.value.forEach((item) => {
            if (item.role === 'agent' && item.streaming) {
                item.streaming = false
            }
        })
    }
}

/**
 * response.stopped / stream_end：
 * 立即隐藏“停止生成”、结束流式光标，但先不释放发送锁。
 * 正常 cancelled 流程继续等待 IDLE，避免上一轮迟到的 IDLE
 * 把下一轮发送状态错误清掉。
 */
function finishStopPresentation(sessionKey, messageId = null) {
    if (!sessionKey) {
        return
    }

    if (!isCurrentGenerationEvent(sessionKey, messageId)) {
        return
    }

    delete stoppableBySession.value[sessionKey]
    delete stopPendingBySession.value[sessionKey]
    finishStreamingForSession(sessionKey, messageId)
}

/**
 * IDLE / final / error / not_running：
 * 本轮生成真正完成，释放发送锁并清理 message_id。
 */
function finishGeneration(sessionKey, messageId = null) {
    if (!sessionKey) {
        return
    }

    if (!isCurrentGenerationEvent(sessionKey, messageId)) {
        return
    }

    delete stoppableBySession.value[sessionKey]
    delete stopPendingBySession.value[sessionKey]
    delete generationMessageIdBySession.value[sessionKey]
    delete generationRequestMessageIdBySession.value[sessionKey]

    setSessionSending(sessionKey, false)
    finishStreamingForSession(sessionKey, messageId)
}

function normalizeHistoryMessages(historyMessages) {
    return historyMessages.map((item, index) => ({
        ...item,
        local_key:
            item.local_key ??
            `${item.role}-${item.message_id}-${item.created_at}-${index}`,
        streaming: false,
    }))
}

function generateClientMessageId() {
    const randomPart =
        typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : Math.random().toString(36).slice(2)

    return `cli_${Date.now()}_${randomPart}`
}

function formatSessionTime(value) {
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) {
        return ''
    }

    return new Intl.DateTimeFormat('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
    }).format(date)
}

function handleMessageScroll() {
    const element = messageListRef.value
    if (!element) return

    const distanceToBottom =
        element.scrollHeight - element.scrollTop - element.clientHeight
    followBottom.value = distanceToBottom < 120
}

function scrollToBottom(force = false) {
    if (scrollFrame) {
        cancelAnimationFrame(scrollFrame)
    }

    void nextTick(() => {
        scrollFrame = requestAnimationFrame(() => {
            const element = messageListRef.value
            if (!element) return

            if (force || followBottom.value) {
                element.scrollTop = element.scrollHeight
            }
        })
    })
}

function openLogin(required = false) {
    loginRequired.value = required
    loginModalOpen.value = true
}

function toggleSidebar() {
    sidebarCollapsed.value = !sidebarCollapsed.value
}

function normalizeCapabilityItems(items) {
    if (!Array.isArray(items)) {
        return []
    }

    return items
        .filter((item) => item && item.name && item.display_name)
        .map((item) => ({
            name: String(item.name),
            display_name: String(item.display_name),
        }))
}

/**
 * 第一次输入 / 时才获取能力列表，之后复用当前页面内存缓存。
 * force=true 用于接口失败后的“重新加载”。
 */
async function loadCapabilities(force = false) {
    if (capabilitiesLoading.value) {
        return
    }

    if (capabilitiesLoaded.value && !force) {
        return
    }

    capabilitiesLoading.value = true
    capabilitiesError.value = ''

    try {
        const response = await apiClient.get('/dp/capabilities')

        // 兼容项目现有 { success, data } 标准响应，以及后端直接返回
        // { skills: [], tools: [] } 两种形式。
        const responseBody = response.data
        const data = Object.prototype.hasOwnProperty.call(
            responseBody ?? {},
            'success',
        )
            ? unwrap(response)
            : responseBody

        capabilitySkills.value = normalizeCapabilityItems(data?.skills)
        capabilityTools.value = normalizeCapabilityItems(data?.tools)
        capabilitiesLoaded.value = true

        if (activeCapabilityIndex.value >= flatCapabilityItems.value.length) {
            activeCapabilityIndex.value = 0
        }
    } catch (error) {
        capabilitiesLoaded.value = false
        capabilitiesError.value =
            error instanceof Error
                ? error.message
                : 'Skills / Tools 列表加载失败。'

        if (isUnauthorizedError(error)) {
            sessionStorage.removeItem(STORAGE_KEYS.accessToken)
            closeCapabilityPanel()
            openLogin(true)
        }
    } finally {
        capabilitiesLoading.value = false
    }
}

function resetCapabilitiesCache() {
    capabilitySkills.value = []
    capabilityTools.value = []
    capabilitiesLoaded.value = false
    capabilitiesLoading.value = false
    capabilitiesError.value = ''
}

function closeCapabilityPanel() {
    capabilityPanelOpen.value = false
    capabilitySearchText.value = ''
    capabilityTriggerStart.value = -1
    capabilityTriggerEnd.value = -1
    activeCapabilityIndex.value = 0
}

function clearCapabilitySelection() {
    selectedCapabilities.value = []
    closeCapabilityPanel()
}

/**
 * 识别当前光标之前最后一个 /。
 * / 后只要还没有输入空白字符，就保持选择面板并用 / 后文本过滤列表。
 */
function handleComposerInput(event) {
    const textarea = event.target
    const value = String(textarea.value ?? '')
    const caret =
        typeof textarea.selectionStart === 'number'
            ? textarea.selectionStart
            : value.length
    const beforeCaret = value.slice(0, caret)
    const slashIndex = beforeCaret.lastIndexOf('/')

    if (slashIndex < 0) {
        closeCapabilityPanel()
        return
    }

    const query = beforeCaret.slice(slashIndex + 1)

    // / 后出现空格或换行，说明已经离开 slash 选择状态。
    if (/\s/.test(query)) {
        closeCapabilityPanel()
        return
    }

    capabilityTriggerStart.value = slashIndex
    capabilityTriggerEnd.value = caret
    capabilitySearchText.value = query
    capabilityPanelOpen.value = true
    activeCapabilityIndex.value = 0

    if (!capabilitiesLoaded.value && !capabilitiesLoading.value) {
        void loadCapabilities()
    }
}

function handleComposerBlur() {
    // 给能力列表 click 留出执行时间；列表使用 mousedown.prevent 时通常不会触发 blur。
    window.setTimeout(() => {
        if (document.activeElement !== composerInputRef.value) {
            closeCapabilityPanel()
        }
    }, 80)
}

function isCapabilitySelected(type, name) {
    return selectedCapabilities.value.some(
        (item) => item.type === type && item.name === name,
    )
}

function isCapabilityActive(type, name) {
    const activeItem = flatCapabilityItems.value[activeCapabilityIndex.value]
    return activeItem?.type === type && activeItem?.name === name
}

function setActiveCapability(type, name) {
    const index = flatCapabilityItems.value.findIndex(
        (item) => item.type === type && item.name === name,
    )

    if (index >= 0) {
        activeCapabilityIndex.value = index
    }
}

function focusComposerAt(position) {
    void nextTick(() => {
        const textarea = composerInputRef.value
        if (!textarea) {
            return
        }

        textarea.focus()
        const nextPosition = Math.max(
            0,
            Math.min(position, inputText.value.length),
        )
        textarea.setSelectionRange(nextPosition, nextPosition)
    })
}

function selectCapability(type, item) {
    if (!item?.name) {
        return
    }

    if (!isCapabilitySelected(type, item.name)) {
        selectedCapabilities.value.push({
            type,
            name: item.name,
            display_name: item.display_name,
        })
    }

    // 将触发选择器的 / 或 /关键词 从普通文本中移除，
    // 能力本身通过上方标签展示，不把 display_name 混入真正发送的 content。
    const start = capabilityTriggerStart.value
    const end = capabilityTriggerEnd.value
    let nextCaret = inputText.value.length

    if (start >= 0 && end >= start) {
        inputText.value =
            inputText.value.slice(0, start) +
            inputText.value.slice(end)
        nextCaret = start
    }

    closeCapabilityPanel()
    focusComposerAt(nextCaret)
}

function removeCapability(item) {
    selectedCapabilities.value = selectedCapabilities.value.filter(
        (selected) =>
            !(
                selected.type === item.type &&
                selected.name === item.name
            ),
    )

    focusComposerAt(inputText.value.length)
}

function moveActiveCapability(step) {
    const length = flatCapabilityItems.value.length
    if (!length) {
        return
    }

    activeCapabilityIndex.value =
        (activeCapabilityIndex.value + step + length) % length
}

function buildCapabilitiesSelection() {
    return {
        skills: selectedCapabilities.value
            .filter((item) => item.type === 'skills')
            .map((item) => item.name),
        tools: selectedCapabilities.value
            .filter((item) => item.type === 'tools')
            .map((item) => item.name),
    }
}

async function ensureSocketConnected() {
    if (pilotSocket.isOpen) {
        return
    }

    // 页面中的“新建会话”和“发送消息”可能几乎同时触发连接恢复，
    // 复用同一个 Promise，避免创建多个 WebSocket。
    if (socketConnectPromise) {
        return socketConnectPromise
    }

    const token = sessionStorage.getItem(STORAGE_KEYS.accessToken)
    const ip =
        sessionStorage.getItem(STORAGE_KEYS.serviceIp) ??
        DEFAULT_SERVICE_IP
    const port =
        sessionStorage.getItem(STORAGE_KEYS.servicePort) ??
        DEFAULT_SERVICE_PORT

    if (!token) {
        throw new Error('缺少登录 Token。')
    }

    socketConnectPromise = pilotSocket.connect(
        buildWsUrl(ip, port, token),
    )

    try {
        await socketConnectPromise
    } finally {
        socketConnectPromise = null
    }
}

async function loadSessionListOnly() {
    const list = await getSessions()
    sessions.value = list
    return list
}

async function loadSessionsAndOpenDefaultConversation(forceNew = false) {
    sessionListLoading.value = true

    try {
        const list = await loadSessionListOnly()

        /**
         * 首次进入 AI 对话页或重新登录后：
         * 1. 左侧仍展示服务端已有的历史会话；
         * 2. 不再自动 selectSession(list[0].session_key)；
         * 3. 直接 POST /dp/sessions 创建一个真实的新会话，并在右侧进入空白新对话。
         *
         * 从齿轮打开设置并确认时，如果仍是当前用户且当前会话还存在，
         * 则保持当前会话，避免每次修改模型都额外创建一个空会话。
         */
        const currentSessionStillExists =
            activeSessionKey.value &&
            list.some(
                (item) => item.session_key === activeSessionKey.value,
            )

        if (forceNew || !currentSessionStillExists) {
            await createAndActivateSession()
        }
    } catch (error) {
        if (isUnauthorizedError(error)) {
            sessionStorage.removeItem(STORAGE_KEYS.accessToken)
            openLogin(true)
            return
        }

        message.error(
            error instanceof Error
                ? error.message
                : '会话列表加载失败。',
        )
    } finally {
        sessionListLoading.value = false
    }
}

async function selectSession(sessionKey) {
    if (
        detailLoading.value &&
        activeSessionKey.value === sessionKey
    ) {
        return
    }

    activeSessionKey.value = sessionKey
    isNewSessionDraft.value = false
    detailLoading.value = true
    messages.value = []
    inputText.value = ''
    clearCapabilitySelection()

    const requestSequence = ++detailRequestSequence

    try {
        const detail = await getSessionDetail(sessionKey)

        // 防止用户快速切换时，旧请求后返回并覆盖新会话。
        if (
            requestSequence !== detailRequestSequence ||
            activeSessionKey.value !== sessionKey
        ) {
            return
        }

        messages.value = normalizeHistoryMessages(detail.messages ?? [])
        sessionStatus.value = detail.status
        setSessionSending(sessionKey, detail.status === 'RUNNING')
        followBottom.value = true
        scrollToBottom(true)
    } catch (error) {
        if (isUnauthorizedError(error)) {
            openLogin(true)
            return
        }

        message.error(
            error instanceof Error
                ? error.message
                : '会话详情加载失败。',
        )
    } finally {
        if (requestSequence === detailRequestSequence) {
            detailLoading.value = false
        }
    }
}

function updateSessionStatus(sessionKey, status) {
    const target = sessions.value.find(
        (item) => item.session_key === sessionKey,
    )
    if (target) {
        target.status = status
    }

    // 每个会话独立维护发送状态，后台会话处理 AI 时不影响当前会话发送。
    if (status === 'RUNNING') {
        setSessionSending(sessionKey, true)
    } else if (status === 'IDLE') {
        finishGeneration(sessionKey)
    }

    if (activeSessionKey.value === sessionKey) {
        sessionStatus.value = status
    }
}

function ensureStreamingAgentMessage(event) {
    const localKey = `agent-${event.message_id}`
    let target = messages.value.find(
        (item) => item.local_key === localKey,
    )

    if (!target) {
        target = {
            message_id: event.message_id,
            correlation_id: event.message_id,
            local_key: localKey,
            role: 'agent',
            content: '',
            created_at: new Date().toISOString(),
            streaming: true,
        }
        messages.value.push(target)
    }

    return target
}

function handleSocketMessage(event) {
    const eventSessionKey = event.session_key

    if (event.type === 'session.status.changed') {
        // 停止按钮严格以服务端 RUNNING 事件为准，不使用 sendMessage 中本地乐观 RUNNING。
        if (event.status === 'RUNNING') {
            markSessionStoppable(eventSessionKey, event.message_id)
        } else if (event.status === 'IDLE') {
            finishGeneration(eventSessionKey, event.message_id)
        }

        updateSessionStatus(eventSessionKey, event.status)
        return
    }

    /**
     * Agent 开始输出后，如果服务端使用了与 message.send 不同的 message_id，
     * 这里使用服务端事件中的 ID 覆盖，保证 response.stop 使用最新的权威 ID。
     */
    if (
        event.type === 'agent.message.delta' &&
        eventSessionKey &&
        event.message_id
    ) {
        setGenerationMessageId(eventSessionKey, event.message_id)
    }

    /**
     * 服务端确认停止：
     * - cancelled：立即隐藏停止按钮并停止流式光标，等待后续 IDLE 再释放发送锁；
     * - not_running：服务端已经没有任务，直接按生成完成处理。
     */
    if (event.type === 'response.stopped') {
        const stopStatus = String(event.status ?? '').toLowerCase()

        if (stopStatus === 'not_running') {
            finishGeneration(eventSessionKey, event.message_id)
        } else {
            finishStopPresentation(eventSessionKey, event.message_id)
        }

        if (activeSessionKey.value === eventSessionKey) {
            scrollToBottom()
        }

        return
    }

    /**
     * stream_end 只负责结束本轮流式展示并隐藏停止按钮。
     * cancelled 流程仍等待 session.status.changed=IDLE 才允许下一条发送。
     */
    if (event.type === 'stream_end') {
        finishStopPresentation(eventSessionKey, event.message_id)
        return
    }

    // final / error 即使来自后台会话，也要先释放该会话自己的发送/停止状态。
    // 消息内容仍只渲染当前选中的会话，后台会话切回时再查询完整历史。
    if (event.type === 'agent.message.final' && eventSessionKey) {
        finishGeneration(eventSessionKey, event.message_id)
    }

    if (event.type === 'error' && eventSessionKey) {
        const errorStatus = String(
            event.status ?? event.code ?? '',
        ).toLowerCase()

        // response.stop 与真实任务状态发生竞态时，后端可能返回 not_running。
        // 这代表任务已经结束，不作为异常提示用户。
        if (errorStatus === 'not_running') {
            finishGeneration(eventSessionKey, event.message_id)
            return
        }

        finishGeneration(eventSessionKey, event.message_id)
    }

    // 当前页面只渲染选中会话。其他会话切回时再查询完整历史。
    if (
        eventSessionKey &&
        eventSessionKey !== activeSessionKey.value
    ) {
        return
    }

    if (event.type === 'agent.message.delta') {
        const target = ensureStreamingAgentMessage(event)
        target.content += event.content
        target.streaming = true
        scrollToBottom()
        return
    }

    if (event.type === 'agent.message.final') {
        const target = ensureStreamingAgentMessage(event)

        // final 是服务端最终权威文本，直接覆盖 delta 累积结果。
        target.content = event.content
        target.streaming = false
        finishGeneration(
            eventSessionKey ?? activeSessionKey.value,
            event.message_id,
        )
        scrollToBottom()

        // 不重新查询详情驱动本次消息渲染，只静默刷新左侧列表。
        void loadSessionListOnly().catch(() => undefined)
        return
    }

    if (event.type === 'error') {
        const errorStatus = String(
            event.status ?? event.code ?? '',
        ).toLowerCase()

        if (errorStatus === 'not_running') {
            finishGeneration(
                eventSessionKey ?? activeSessionKey.value,
                event.message_id,
            )
            return
        }

        finishGeneration(
            eventSessionKey ?? activeSessionKey.value,
            event.message_id,
        )
        message.error(
            typeof event.message === 'string'
                ? event.message
                : 'AI 服务返回错误。',
        )
    }
}

function normalizeCreatedSession(createdSession) {
    const createdAt = createdSession.created_at
        ? createdSession.created_at.replace(/(\.\d{3})\d+$/, '$1')
        : new Date().toISOString()

    return {
        session_key: createdSession.session_key,
        title: createdSession.title || '新对话',
        status: createdSession.status || 'IDLE',
        bound_client_instance_id:
            createdSession.bound_client_instance_id ?? null,
        updated_at: createdAt,
        message_count: 0,
        pending_user_turn: false,
        message_type: 1,
    }
}

/**
 * 调用 POST /dp/sessions 创建真实会话，并立即切换到该会话。
 * createSessionPromise 用来防止用户连续点击“新建对话”时重复创建。
 */
async function createAndActivateSession() {
    if (createSessionPromise) {
        return createSessionPromise
    }

    createSessionPromise = (async () => {
        creatingSession.value = true
        detailRequestSequence += 1

        const previousState = {
            activeSessionKey: activeSessionKey.value,
            messages: messages.value,
            inputText: inputText.value,
            selectedCapabilities: [...selectedCapabilities.value],
            sessionStatus: sessionStatus.value,
            isNewSessionDraft: isNewSessionDraft.value,
        }

        // 点击按钮后立即进入空白的新会话界面。
        // 如果用户此时直接发送，resolveSessionKeyForSend 会等待同一个创建请求。
        activeSessionKey.value = null
        messages.value = []
        inputText.value = ''
        clearCapabilitySelection()
        sessionStatus.value = 'IDLE'
        isNewSessionDraft.value = true
        followBottom.value = true

        let createdSession
        try {
            createdSession = await createSession()
        } catch (error) {
            // 创建失败时恢复原会话，避免用户当前页面内容丢失。
            activeSessionKey.value = previousState.activeSessionKey
            messages.value = previousState.messages
            inputText.value = previousState.inputText
            selectedCapabilities.value = previousState.selectedCapabilities
            sessionStatus.value = previousState.sessionStatus
            isNewSessionDraft.value = previousState.isNewSessionDraft
            throw error
        }

        if (!createdSession?.session_key) {
            activeSessionKey.value = previousState.activeSessionKey
            messages.value = previousState.messages
            inputText.value = previousState.inputText
            selectedCapabilities.value = previousState.selectedCapabilities
            sessionStatus.value = previousState.sessionStatus
            isNewSessionDraft.value = previousState.isNewSessionDraft
            throw new Error('创建会话成功，但接口没有返回 session_key。')
        }

        const sessionItem = normalizeCreatedSession(createdSession)
        const existingIndex = sessions.value.findIndex(
            (item) => item.session_key === sessionItem.session_key,
        )

        if (existingIndex >= 0) {
            sessions.value.splice(existingIndex, 1, sessionItem)
        } else {
            // 新建会话归入“今天”，并显示在列表最上方。
            sessions.value.unshift(sessionItem)
        }

        activeSessionKey.value = sessionItem.session_key
        messages.value = []
        // 不在创建完成时再次清空输入框：用户可能已经在“新建对话”请求期间开始输入。
        sessionStatus.value = sessionItem.status
        isNewSessionDraft.value = true
        followBottom.value = true

        return sessionItem.session_key
    })()

    try {
        return await createSessionPromise
    } finally {
        creatingSession.value = false
        createSessionPromise = null
    }
}

async function resolveSessionKeyForSend() {
    if (activeSessionKey.value) {
        // 已经通过“新建对话”按钮创建，或正在使用历史会话。
        isNewSessionDraft.value = false
        return activeSessionKey.value
    }

    // 兼容会话列表为空、用户直接输入并发送的情况。
    const newSessionKey = await createAndActivateSession()
    isNewSessionDraft.value = false
    return newSessionKey
}

async function sendMessage() {
    const content = inputText.value.trim()
    if (!content || isCurrentSessionSending.value) {
        return
    }

    const selectedModelId = Number(
        sessionStorage.getItem(STORAGE_KEYS.selectedModelId),
    )

    if (!Number.isInteger(selectedModelId) || selectedModelId <= 0) {
        message.warning('请先选择推理模型。')
        openLogin(false)
        return
    }

    let sendingSessionKey = null

    try {
        // WebSocket 可能被服务端因空闲超时等原因关闭。
        // 用户再次操作时先使用 sessionStorage 中的 Token 自动恢复连接，
        // 不要求重新输入用户名和密码。
        await ensureSocketConnected()

        const sessionKey = await resolveSessionKeyForSend()
        sendingSessionKey = sessionKey
        const clientMessageId = generateClientMessageId()
        const capabilitiesSelection = buildCapabilitiesSelection()

        const optimisticUserMessage = {
            message_id: clientMessageId,
            correlation_id: clientMessageId,
            local_key: `user-${clientMessageId}`,
            role: 'user',
            content,
            created_at: new Date().toISOString(),
            streaming: false,
        }

        // 先本地乐观渲染，用户无需等待服务端历史接口。
        messages.value.push(optimisticUserMessage)
        inputText.value = ''
        clearCapabilitySelection()
        setSessionSending(sessionKey, true)

        // 保存 message.send 的原始 ID。
        // generationMessageId 作为 response.stop 的当前目标；
        // generationRequestMessageId 用于识别后续迟到的旧事件，防止串轮次。
        setGenerationRequestMessageId(sessionKey, clientMessageId)
        setGenerationMessageId(sessionKey, clientMessageId)
        setStopPending(sessionKey, false)

        updateSessionStatus(sessionKey, 'RUNNING')
        followBottom.value = true
        scrollToBottom(true)

        const payload = {
            type: 'message.send',
            session_key: sessionKey,
            content,
            message_id: clientMessageId,
            model_id: selectedModelId,
            capabilities_selection: capabilitiesSelection,
        }

        pilotSocket.send(payload)
    } catch (error) {
        setSessionSending(sendingSessionKey, false)

        if (isUnauthorizedError(error)) {
            sessionStorage.removeItem(STORAGE_KEYS.accessToken)
            openLogin(true)
            return
        }

        message.error(
            error instanceof Error
                ? error.message
                : '消息发送失败。',
        )
    }
}

async function stopGeneration() {
    const sessionKey = activeSessionKey.value

    if (
        !sessionKey ||
        !stoppableBySession.value[sessionKey] ||
        stopPendingBySession.value[sessionKey]
    ) {
        return
    }

    const messageId = generationMessageIdBySession.value[sessionKey]

    if (!messageId) {
        // 理论上发送消息时已经保存 clientMessageId；
        // 如果后端恢复了一个没有 message_id 的 RUNNING 历史会话，则不能构造 stop 请求。
        message.warning('当前生成任务缺少 message_id，暂时无法停止。')
        return
    }

    // 用户点击后立即禁用停止按钮，避免重复发送 response.stop。
    setStopPending(sessionKey, true)

    try {
        await ensureSocketConnected()

        pilotSocket.send({
            type: 'response.stop',
            session_key: sessionKey,
            message_id: messageId,
        })
    } catch (error) {
        // 请求在本地都没有成功发出去时允许用户再次点击。
        setStopPending(sessionKey, false)

        if (isUnauthorizedError(error)) {
            sessionStorage.removeItem(STORAGE_KEYS.accessToken)
            openLogin(true)
            return
        }

        message.error(
            error instanceof Error
                ? error.message
                : '停止生成请求发送失败。',
        )
    }
}

function handleInputKeydown(event) {
    if (capabilityPanelOpen.value) {
        if (event.key === 'ArrowDown') {
            event.preventDefault()
            moveActiveCapability(1)
            return
        }

        if (event.key === 'ArrowUp') {
            event.preventDefault()
            moveActiveCapability(-1)
            return
        }

        if (event.key === 'Escape') {
            event.preventDefault()
            closeCapabilityPanel()
            return
        }

        if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault()

            const activeItem =
                flatCapabilityItems.value[activeCapabilityIndex.value]

            if (activeItem) {
                selectCapability(activeItem.type, activeItem)
            }

            return
        }
    }

    if (event.key !== 'Enter') {
        return
    }

    // Enter 发送，Shift+Enter 换行。
    if (!event.shiftKey) {
        event.preventDefault()
        void sendMessage()
    }
}

async function handleNewConversation() {
    if (creatingSession.value) {
        return
    }

    try {
        // POST /dp/sessions 本身走 HTTP，但新会话随后要通过 WebSocket 发消息。
        // 因此在创建前先自动恢复已断开的 WebSocket。
        await ensureSocketConnected()
        await createAndActivateSession()
    } catch (error) {
        if (isUnauthorizedError(error)) {
            sessionStorage.removeItem(STORAGE_KEYS.accessToken)
            openLogin(true)
            return
        }

        // Token 仍存在但重连失败时，打开设置弹窗供用户检查服务地址。
        if (!pilotSocket.isOpen) {
            openLogin(false)
        }

        message.error(
            error instanceof Error
                ? error.message
                : '新建会话失败。',
        )
    }
}

async function handleLoginConnected() {
    // required=true 表示首次未登录或 Token 已失效后的重新登录。
    // 这种情况登录成功后默认进入一个新会话。
    const shouldStartNewConversation = loginRequired.value
    loginRequired.value = false

    // 登录用户或服务地址可能已经改变，下一次输入 / 时重新获取能力列表。
    resetCapabilitiesCache()
    clearCapabilitySelection()

    try {
        await ensureSocketConnected()
        await loadSessionsAndOpenDefaultConversation(
            shouldStartNewConversation,
        )
    } catch (error) {
        message.error(
            error instanceof Error
                ? error.message
                : '连接恢复失败。',
        )
    }
}

async function bootstrap() {
    const storedBaseUrl = restoreApiBaseUrl()

    if (!storedBaseUrl) {
        setApiBaseUrl(
            buildApiBaseUrl(
                DEFAULT_SERVICE_IP,
                DEFAULT_SERVICE_PORT,
            ),
        )
    }

    const token = sessionStorage.getItem(STORAGE_KEYS.accessToken)
    if (token) {
        try {
            await ensureSocketConnected()
        } catch {
            // HTTP Token 可能仍有效，继续请求会话列表；发送时再提示连接状态。
        }
    }

    // 进入 AI 对话页时默认创建并打开一个新会话，而不是打开历史第一条。
    await loadSessionsAndOpenDefaultConversation(true)
}

onMounted(() => {
    unsubscribeSocketMessage =
        pilotSocket.subscribeMessage(handleSocketMessage)
    unsubscribeSocketState = pilotSocket.subscribeState((state) => {
        socketState.value = state

        if (state === 'DISCONNECTED') {
            // 连接断开后释放本地锁，并清理停止生成的临时状态，
            // 避免 Qt WebEngine / WebSocket 重连后残留旧的停止按钮。
            sendingBySession.value = {}
            stoppableBySession.value = {}
            stopPendingBySession.value = {}
            generationMessageIdBySession.value = {}
            generationRequestMessageIdBySession.value = {}
        }
    })

    void bootstrap()
})

onBeforeUnmount(() => {
    unsubscribeSocketMessage?.()
    unsubscribeSocketState?.()

    if (scrollFrame) {
        cancelAnimationFrame(scrollFrame)
    }

    pilotSocket.close()
})
</script>

<style scoped>
.pilot-shell {
    display: flex;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 400px;
    overflow: hidden;
    background: #f7f9fb;
    border: 1px solid #b9cfdf;
}

.session-sidebar {
    display: flex;
    flex-shrink: 1;
    flex: 0 1 244px;
    width: 244px;
    min-width: 100px;
    flex-direction: column;
    padding: 15px 12px 10px;
    overflow: hidden;
    background: #e7edf2;
    border-right: 1px solid #b9cfdf;
    transition:
        flex-basis 0.2s ease,
        width 0.2s ease,
        padding 0.2s ease;
}

.brand-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 28px;
}

.sidebar-toggle-button {
    flex: 0 0 auto;
}

.brand {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 17px;
}

.online-dot {
    width: 11px;
    height: 11px;
    background: #a8b1ba;
    border-radius: 50%;
}

.online-dot.online {
    background: #0cbd72;
    box-shadow: 0 0 0 4px rgba(12, 189, 114, 0.12);
}

.icon-button {
    display: grid;
    width: 34px;
    height: 34px;
    padding: 0;
    color: #17212b;
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: 8px;
    place-items: center;
}

.icon-button:hover {
    background: rgba(255, 255, 255, 0.74);
}

.icon-button.small {
    width: 28px;
    height: 28px;
    color: #4a83a9;
    border: 1px solid #7ca7c3;
    border-radius: 2px;
}

.new-chat-button {
    height: 40px;
    margin: 12px 0 8px;
    font-weight: 600;
    background: #fff;
    border-color: #b7cedd;
    border-radius: 8px;
    box-shadow: 0 1px 2px rgba(74, 100, 125, 0.08);
}

.session-scroll {
    flex: 1;
    min-height: 0;
    padding-right: 3px;
    overflow-y: auto;
    overscroll-behavior: contain;
}

.session-group h3 {
    position: sticky;
    top: 0;
    z-index: 2;
    margin: 8px 0 7px;
    padding: 7px 3px 5px;
    font-size: 15px;
    background: #e7edf2;
}

.recent-group {
    margin-top: 28px;
}

.session-item {
    display: flex;
    width: 100%;
    min-height: 38px;
    padding: 0 10px;
    margin-bottom: 3px;
    color: #17212b;
    text-align: left;
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: 7px;
    outline: none;
    align-items: center;
}

.session-item:hover {
    background: rgba(255, 255, 255, 0.58);
}

.session-item.active {
    background: #d3d8dd;
}

.session-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.session-meta {
    display: none;
    margin-left: 6px;
    color: #8c98a3;
    font-size: 11px;
}

.session-item:hover .session-meta,
.session-item.active .session-meta {
    display: inline;
}

.empty-group {
    padding: 10px;
    color: #98a4ae;
    font-size: 13px;
}

.sidebar-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 42px;
    padding: 6px 0 0 8px;
}

.connection-label {
    color: #7c8894;
    font-size: 12px;
}

.settings-button {
    font-size: 21px;
}

.chat-panel {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    min-width: 200px;
    overflow: hidden;
    background: #f7f9fb;
}

.chat-header {
    display: flex;
    flex: 0 0 62px;
    align-items: center;
    justify-content: flex-start;
    padding: 0 24px;
    background: rgba(247, 249, 251, 0.96);
    border-bottom: 1px solid #e5ebf0;
}

.chat-header-sidebar-toggle {
    flex: 0 0 auto;
    margin-right: 12px;
}

.chat-header-content {
    min-width: 0;
}

.chat-title {
    max-width: 620px;
    overflow: hidden;
    font-weight: 600;
    font-size: 15px;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.chat-subtitle {
    margin-top: 3px;
    color: #8c98a3;
    font-size: 12px;
}

.message-list {
    flex: 1;
    min-height: 0;
    padding: 24px 26px 18px;
    overflow-y: auto;
    overscroll-behavior: contain;
}

.message-row {
    display: flex;
    width: 100%;
    margin-bottom: 22px;
    align-items: flex-start;
}

.message-row.user {
    justify-content: flex-end;
}

.message-avatar {
    flex: 0 0 auto;
    margin-top: 4px;
}

.agent-avatar {
    margin-right: 12px;
    color: #295d82;
    background: #d6eafa;
}

.user-avatar {
    margin-left: 12px;
    color: #3f6f99;
    background: #deebf8;
}

.message-bubble {
    max-width: min(72%, 820px);
    padding: 14px 17px;
    color: #14202b;
    line-height: 1.72;
    background: #fff;
    border: 1px solid #e2e9ef;
    border-radius: 16px;
    box-shadow: 0 3px 12px rgba(51, 78, 104, 0.05);
}

.message-row.agent .message-bubble {
    border-top-left-radius: 5px;
}

.message-row.user .message-bubble {
    background: #a9c9f1;
    border-color: #a9c9f1;
    border-top-right-radius: 5px;
}

.message-bubble.failed {
    border-color: #ff7875;
}

.message-content {
    word-break: break-word;
}

.plain-message-content {
    white-space: pre-wrap;
}

.markdown-body {
    width: 100%;
    color: #14202b;
    line-height: 1.72;
    white-space: normal;
}


/* =========================
   AI Markdown
========================= */

.markdown-body :deep(> :first-child) {
    margin-top: 0;
}

.markdown-body :deep(> :last-child) {
    margin-bottom: 0;
}

.markdown-body :deep(p) {
    margin: 0 0 12px;
}

.markdown-body :deep(h1),
.markdown-body :deep(h2),
.markdown-body :deep(h3),
.markdown-body :deep(h4),
.markdown-body :deep(h5),
.markdown-body :deep(h6) {
    margin: 18px 0 10px;
    color: #1f2937;
    font-weight: 600;
    line-height: 1.4;
}

.markdown-body :deep(h1) {
    font-size: 24px;
}

.markdown-body :deep(h2) {
    font-size: 21px;
}

.markdown-body :deep(h3) {
    font-size: 18px;
}

.markdown-body :deep(h4) {
    font-size: 16px;
}

.markdown-body :deep(ul),
.markdown-body :deep(ol) {
    padding-left: 24px;
    margin: 8px 0 12px;
}

.markdown-body :deep(li) {
    margin: 4px 0;
}

.markdown-body :deep(strong) {
    font-weight: 600;
}

.markdown-body :deep(blockquote) {
    padding: 8px 14px;
    margin: 12px 0;
    color: #596b7c;
    background: #f5f8fa;
    border-left: 4px solid #9bbcd5;
}

/* Markdown 表格 */
.markdown-body :deep(table) {
    width: 100%;
    margin: 12px 0;
    border-collapse: collapse;
    border-spacing: 0;
    border: 1px solid #d9e2ea;
}

.markdown-body :deep(th),
.markdown-body :deep(td) {
    padding: 9px 12px;
    text-align: left;
    vertical-align: top;
    border: 1px solid #d9e2ea;
}

.markdown-body :deep(th) {
    font-weight: 600;
    background: #f3f6f9;
}

.markdown-body :deep(tr:nth-child(even) td) {
    background: #fafcfd;
}

/* 行内代码 */
.markdown-body :deep(code) {
    padding: 2px 5px;
    color: #d14;
    font-family: Consolas, Monaco, "Courier New", monospace;
    font-size: 13px;
    background: #f2f4f6;
    border-radius: 4px;
}

/* 代码块 */
.markdown-body :deep(pre) {
    padding: 14px;
    margin: 12px 0;
    overflow-x: auto;
    background: #f3f5f7;
    border: 1px solid #e1e5e9;
    border-radius: 8px;
}

.markdown-body :deep(pre code) {
    padding: 0;
    color: #263442;
    background: transparent;
}

.markdown-body :deep(a) {
    color: #1677ff;
    text-decoration: none;
}

.markdown-body :deep(a:hover) {
    text-decoration: underline;
}

.markdown-body :deep(hr) {
    margin: 16px 0;
    border: 0;
    border-top: 1px solid #dfe5eb;
}

/* Agent 返回宽表格时允许横向滚动 */
.message-row.agent .message-bubble {
    max-width: min(85%, 1000px);
    overflow-x: auto;
}

.stream-cursor {
    display: inline-block;
    width: 7px;
    height: 17px;
    margin-left: 3px;
    vertical-align: -3px;
    background: currentColor;
    border-radius: 2px;
    animation: blink 0.9s steps(1) infinite;
}


.welcome-state {
    display: flex;
    min-height: 360px;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    color: #6f7f8d;
    text-align: center;
}

.welcome-state h2 {
    margin: 16px 0 8px;
    color: #33485b;
    font-size: 21px;
}

.welcome-state p {
    max-width: 460px;
    line-height: 1.7;
}

.welcome-icon {
    display: grid;
    width: 64px;
    height: 64px;
    color: #4b83ad;
    font-size: 32px;
    background: #dcecf9;
    border-radius: 50%;
    place-items: center;
}

.composer-wrapper {
    position: relative;
    flex: 0 0 132px;
    min-height: 132px;
    padding: 12px 20px 18px;
    background: #f7f9fb;
}

/* =========================
   Slash Skills / Tools Picker
========================= */

.capability-picker {
    position: absolute;
    right: 20px;
    bottom: calc(100% - 4px);
    left: 20px;
    z-index: 30;
    overflow: hidden;
    background: #fff;
    border: 1px solid #dbe4ec;
    border-radius: 12px;
    box-shadow:
        0 12px 34px rgba(34, 56, 76, 0.16),
        0 2px 8px rgba(34, 56, 76, 0.08);
}

.capability-picker-header {
    display: flex;
    min-height: 44px;
    padding: 0 14px;
    color: #25384a;
    background: #f8fafc;
    border-bottom: 1px solid #edf1f4;
    align-items: center;
    justify-content: space-between;
}

.capability-picker-header > span {
    font-weight: 600;
    font-size: 13px;
}

.capability-picker-header > small {
    color: #98a4af;
    font-size: 11px;
}

.capability-picker-body {
    max-height: 250px;
    padding: 7px;
    overflow-y: auto;
    overscroll-behavior: contain;
}

.capability-group + .capability-group {
    margin-top: 8px;
}

.capability-group-title {
    padding: 6px 8px 5px;
    color: #8a97a3;
    font-weight: 600;
    font-size: 11px;
    letter-spacing: 0.02em;
}

.capability-option {
    display: flex;
    width: 100%;
    min-height: 38px;
    padding: 5px 9px;
    color: #223243;
    text-align: left;
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: 7px;
    outline: none;
    align-items: center;
}

.capability-option:hover,
.capability-option.active {
    background: #edf5fb;
}

.capability-option.selected {
    background: #f4f8fb;
}

.capability-option-icon {
    display: grid;
    flex: 0 0 28px;
    width: 28px;
    height: 28px;
    margin-right: 8px;
    font-size: 14px;
    border-radius: 7px;
    place-items: center;
}

.capability-option-icon.skill {
    color: #8455c5;
    background: #f0e8fb;
}

.capability-option-icon.tool {
    color: #3479a8;
    background: #e5f1f8;
}

.capability-option-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: 13px;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.capability-selected-mark {
    flex: 0 0 auto;
    margin-left: 8px;
    color: #6b879d;
    font-size: 11px;
}

.capability-state {
    display: flex;
    min-height: 76px;
    padding: 16px;
    color: #8b98a4;
    font-size: 12px;
    text-align: center;
    align-items: center;
    justify-content: center;
    flex-direction: column;
}

.capability-state.error {
    color: #b35d5d;
}

.capability-retry {
    padding: 4px 10px;
    margin-top: 8px;
    color: #427fa8;
    cursor: pointer;
    background: #f3f8fb;
    border: 1px solid #c9dce8;
    border-radius: 6px;
}

.selected-capabilities {
    display: flex;
    height: 32px;
    padding: 5px 10px 2px;
    overflow-x: auto;
    overflow-y: hidden;
    white-space: nowrap;
    gap: 6px;
    align-items: center;
}

.selected-capability-tag {
    display: inline-flex;
    flex: 0 0 auto;
    max-width: 260px;
    height: 25px;
    padding: 0 4px 0 8px;
    color: #355b78;
    font-size: 12px;
    background: #edf5fb;
    border: 1px solid #cfe0ec;
    border-radius: 7px;
    align-items: center;
    gap: 5px;
}

.selected-capability-name {
    max-width: 205px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.selected-capability-remove {
    display: grid;
    width: 18px;
    height: 18px;
    padding: 0;
    color: #8295a4;
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: 4px;
    place-items: center;
}

.selected-capability-remove:hover {
    color: #344f63;
    background: rgba(87, 123, 149, 0.12);
}

.composer {
    height: 102px;
    overflow: hidden;
    background: #fff;
    border: 2px solid #bed5e5;
    border-radius: 11px;
    box-shadow: 0 4px 16px rgba(47, 78, 104, 0.05);
}

.composer:focus-within {
    border-color: #7faee2;
    box-shadow: 0 0 0 3px rgba(68, 139, 217, 0.11);
}

.composer-input {
    display: block;
    width: 100%;
    height: 62px;
    padding: 12px 14px 5px;
    color: #263442;
    line-height: 1.55;
    resize: none;
    background: transparent;
    border: 0;
    outline: none;
}

.composer-input.has-capabilities {
    height: 30px;
    padding-top: 2px;
    padding-bottom: 2px;
}

.composer-input::placeholder {
    color: #b1bac3;
}

.composer-actions {
    display: flex;
    height: 38px;
    align-items: center;
    padding: 0 9px;
}

.composer-icon-button,
.send-button,
.stop-button {
    display: grid;
    width: 31px;
    height: 31px;
    padding: 0;
    border: 0;
    border-radius: 7px;
    place-items: center;
}

.composer-icon-button {
    color: #7c8791;
    font-size: 19px;
    background: transparent;
}

.input-hint {
    flex: 1;
    margin-left: 8px;
    color: #a4adb6;
    font-size: 11px;
}

.send-button {
    color: #fff;
    cursor: pointer;
    background: #4f8fd8;
    transition: background-color 0.2s ease;
}

.send-button:hover:not(:disabled) {
    background: #3f7fc7;
}

.send-button:disabled {
    color: #aeb7c0;
    cursor: not-allowed;
    background: #eef2f6;
    font-size: 25px;
}

.stop-button {
    color: #fff;
    font-size: 16px;
    cursor: pointer;
    background: #5f6f7e;
    transition:
        background-color 0.2s ease,
        opacity 0.2s ease;
}

.stop-button:hover:not(:disabled) {
    background: #4f5f6d;
}

.stop-button:disabled {
    color: #d6dde3;
    cursor: not-allowed;
    background: #9aa7b2;
}

@keyframes blink {

    0%,
    45% {
        opacity: 1;
    }

    46%,
    100% {
        opacity: 0;
    }
}

@media (max-height: 400px) {
    .pilot-shell {
        overflow-y: auto;
    }
}

@media (max-width: 600px) {
    .session-sidebar {
        flex-basis: 100px;
        width: 100px;
        padding-left: 6px;
        padding-right: 6px;
    }

    .chat-header {
        padding: 0 12px;
    }

    .message-list {
        padding: 12px;
    }

    .composer-wrapper {
        padding: 8px;
    }

    .capability-picker {
        right: 8px;
        left: 8px;
    }

    .capability-picker-body {
        max-height: 210px;
    }

    .selected-capability-tag {
        max-width: 190px;
    }

    .selected-capability-name {
        max-width: 135px;
    }
}

@media (min-width: 601px) and (max-width: 1000px) {
    .session-sidebar {
        flex-basis: 200px;
        width: 200px;
    }


    .message-bubble {
        max-width: 82%;
    }

    .input-hint {
        display: none;
    }
}
</style>