import type { EventRepeat, ReminderUnit, Weekday, WeekOfMonth } from '../backend'
import { durationText } from './duration'
import type { Messages } from './vi'

const REMINDER_UNITS: Record<ReminderUnit, string> = {
  minutes: '分钟',
  hours: '小时',
  days: '天',
  weeks: '周'
}

const REPEAT_UNITS: Record<EventRepeat, string> = {
  daily: '天',
  weekly: '周',
  monthly: '个月',
  yearly: '年'
}

const LONG_WEEKDAYS: Record<Weekday, string> = {
  mon: '星期一',
  tue: '星期二',
  wed: '星期三',
  thu: '星期四',
  fri: '星期五',
  sat: '星期六',
  sun: '星期日'
}

const WEEKS_OF_MONTH: Record<WeekOfMonth, string> = {
  1: '第一个',
  2: '第二个',
  3: '第三个',
  4: '第四个',
  [-1]: '最后一个'
}

export const zh: Messages = {
  locale: 'zh-CN',
  voiceLocale: 'zh-CN',
  date: (y, m, d) => `${y}/${m}/${d}`,
  duration: (seconds) =>
    durationText(seconds, {
      hour: (n) => `${n} 小时`,
      minute: (n) => `${n} 分钟`,
      second: (n) => `${n} 秒`
    }),
  app: {
    name: 'Voice Calendar Agent',
    signInFailed: (reason) => `无法登录：${reason}`,
    signedInGoogle: (email) => `已登录 ${email}。命令会直接操作您的 Google 日历。`,
    signedInLocal: '已登录。您正在使用内置日历。',
    signedOut: '已退出登录。',
    signedOutEverywhere: '已在所有设备上退出登录。',
    accountDeleted: '账户及其全部数据已删除。',
    signOutFailed: (reason) => `无法退出登录：${reason}`,
    googleDisconnected: '已断开 Google。您正在使用内置日历。',
    googleDisconnectFailed: (reason) => `无法断开 Google：${reason}`,
    sendFailed: (reason) => `发送请求时出错：${reason}`,
    failed: (reason) => `出错了：${reason}`,
    settings: '设置',
    close: '关闭面板'
  },
  header: {
    unreachable: '无法连接服务器',
    signingIn: '正在浏览器中登录',
    connecting: '正在连接服务器',
    server: (url) => `服务器：${url}`,
    tools: '工具',
    conversations: '对话列表',
    conversationsShort: '对话',
    help: '帮助',
    settings: '设置',
    toLight: '切换到浅色主题',
    toDark: '切换到深色主题',
    lightTheme: '浅色主题',
    darkTheme: '深色主题',
    light: '浅色',
    dark: '深色',
    cancel: '取消',
    signInGoogle: '使用 Google 登录',
    signInGoogleHint: '打开浏览器，用 Google 登录',
    signInDev: '测试登录',
    signInDevHint: '使用已配置的测试账号',
    signedIn: '已登录',
    signOut: '退出登录',
    signOutHint: '退出此账号',
    googleCalendar: 'Google 日历',
    localCalendar: '内置日历',
    reconnectGoogle: '重新连接 Google',
    reconnectGoogleHint: 'Google 授权已失效，请重新登录',
    disconnectGoogle: '断开 Google',
    disconnectGoogleHint: '撤销 Google 授权，改用内置日历',
    connectGoogle: '连接 Google',
    connectGoogleHint: '用 Google 登录以使用 Google 日历',
    timeZone: '日历时区'
  },
  chat: {
    label: '对话',
    emptyTitle: '您想安排什么？',
    emptyText: '说或输入一句话，例如“明天我有什么安排？”',
    llmTitle: '今天需要我帮什么忙？',
    llmText: '可以提问、写作、翻译、计算、制定计划，也可以说出要安排的日程。',
    signedOutTitle: '从您的日历开始',
    signedOutText: '登录后即可用语音查看日程、预约或查找空闲时间。',
    you: '您',
    assistant: '助手',
    working: '助手正在处理…',
    confirm: '确认',
    cancel: '取消',
    needsConfirm: '等你确认',
    needsAnswer: '等你回答',
    copy: '复制',
    copyCode: '复制代码',
    copied: '已复制',
    copyFailed: '无法复制'
  },
  choices: {
    pickOne: '选择一个日程',
    pickSeveral: '选择一个或多个日程',
    pickTime: '选择时间',
    pickValue: '选择一个答案',
    otherTime: '其他时间',
    useTime: '用这个时间',
    selectAll: '全选',
    clear: '取消选择',
    remove: (n) => (n > 0 ? `删除选中的 ${n} 个日程` : '勾选要删除的日程'),
    pick: (n) => (n > 0 ? `选择选中的 ${n} 个日程` : '勾选要选择的日程'),
    number: (numbers, label) => `${numbers}号${label === undefined ? '' : `：${label}`}`
  },
  event: {
    untitled: '日程',
    allDay: '全天',
    location: '地点',
    notes: '备注',
    openInGoogle: '在 Google 日历中打开',
    reminder: '通知',
    repeat: '重复',
    tag: '标签',
    busy: '忙碌',
    free: '有空',
    now: '正在进行',
    over: '已结束',
    edit: '编辑详情',
    editNamed: (title) => `编辑日程“${title}”的详情`,
    before: (amount, unit) => `提前 ${amount} ${REMINDER_UNITS[unit]}`,
    atStart: '开始时',
    noReminder: '不提醒',
    startsIn: (amount, unit) => `${amount} ${REMINDER_UNITS[unit]}后开始`,
    startsNow: '现在开始',
    startsAt: (time, weekday, day, month) => `${Number(month)}月${Number(day)}日${weekday} ${time}`,
    units: REMINDER_UNITS,
    repeats: {
      daily: '每天',
      weekly: '每周',
      monthly: '每月',
      yearly: '每年',
      workdays: '工作日（周一至周五）',
      custom: '重复'
    },
    repeatEvery: (interval, unit) => `每 ${interval} ${REPEAT_UNITS[unit]}`,
    repeatOn: (repeat, days) => `${repeat}的${days.replaceAll(', ', '、')}`,
    repeatUntil: (repeat, date) => `${repeat}，到 ${date}`,
    repeatTimes: (repeat, count) => `${repeat}，共 ${count} 次`,
    weekdays: {
      mon: '周一',
      tue: '周二',
      wed: '周三',
      thu: '周四',
      fri: '周五',
      sat: '周六',
      sun: '周日'
    },
    longWeekdays: LONG_WEEKDAYS,
    weekdayOfMonth: (weekday, week) => `${WEEKS_OF_MONTH[week]}${LONG_WEEKDAYS[weekday]}`,
    emailAt: (when) => `邮件：${when}`,
    visibilities: { public: '公开', private: '私密' },
    guests: '参加者',
    moreGuests: (n) => `还有 ${n} 人`,
    answers: { yes: '参加', no: '不参加', maybe: '可能参加', none: '尚未回复' },
    myAnswers: {
      yes: '你会参加',
      no: '你不参加',
      maybe: '你可能参加',
      none: '你还没有回复邀请'
    },
    joinMeet: '加入 Google Meet',
    joinCall: '加入视频通话',
    colors: {
      tomato: '红色',
      flamingo: '粉色',
      tangerine: '橙色',
      banana: '黄色',
      sage: '浅绿色',
      basil: '绿色',
      peacock: '浅蓝色',
      blueberry: '蓝色',
      lavender: '淡紫色',
      grape: '紫色',
      graphite: '灰色'
    }
  },
  editor: {
    title: '日程详情',
    name: '标题',
    nameRequired: '请填写日程的标题。',
    times: {
      start: '开始',
      startDate: '开始日期',
      startTime: '开始时间',
      end: '结束',
      endDate: '结束日期',
      endTime: '结束时间',
      missing: '请填写完整的日期和时间。',
      order: '日程必须在开始之后结束。',
      day: '按这种重复方式，多次日程只能一起改时间，不能一起改日期。'
    },
    place: '地点',
    placeHint: '添加地点',
    reminders: '通知',
    reminderModes: {
      default: '按日历的默认设置',
      custom: '自定义',
      none: '不提醒'
    },
    reminderAmount: (n) => `通知 ${n}：提前多久`,
    reminderUnit: (n) => `通知 ${n}：单位`,
    beforeStart: '开始之前',
    reminderWay: (n) => `通知 ${n}：方式`,
    reminderWays: { popup: '通知', email: '邮件' },
    addReminder: '添加通知',
    removeReminder: (n) => `删除通知 ${n}`,
    reminderRange: '通知最早可以设在开始前 4 周。',
    repeat: '重复',
    repeatNone: '不重复',
    repeatCustom: '自定义规则',
    repeatCustomHint: '这个日程按自定义规则重复，请在 Google 日历中修改。',
    rule: {
      own: '自定义…',
      every: '重复间隔',
      unit: '天、周、月或年',
      units: { one: REPEAT_UNITS, many: REPEAT_UNITS },
      days: '在这几天',
      inMonth: '每月的哪一天',
      onDate: (day) => `${day} 日`,
      onWeekday: (weekday) => weekday,
      end: '结束重复',
      ends: { never: '永不结束', until: '到某一天', count: '重复几次后' },
      until: '最后一天',
      count: '次数',
      times: '次',
      first: (day) => `第一次是 ${day}。`,
      range: (max) => `请输入 1 到 ${max} 之间的数字。`,
      untilRange: '请选择不早于开始日期的一天。'
    },
    scopes: {
      label: '更改应用到',
      occurrence: '仅这一次',
      following: '这一次及以后',
      series: '所有重复',
      fixed: '不能只为一次修改重复方式。',
      whole: '更改会应用到这个日程的所有重复。'
    },
    tag: '颜色标签',
    tagDefault: '日历的颜色',
    showAs: '状态',
    visibility: '公开范围',
    visibilityDefault: '按日历的默认设置',
    meet: {
      label: '视频通话',
      add: '添加 Google Meet',
      pending: '保存后会生成链接。',
      remove: '移除视频通话'
    },
    guests: {
      label: '参加者',
      hint: '输入邮箱后按回车键',
      remove: (name) => `移除 ${name}`,
      organizer: '组织者',
      count: (n) => `${n} 位参加者`,
      notify: '发邮件通知参加者',
      invalid: '邮箱地址不正确，例如：name@example.com',
      tooMany: (max) => `每次最多邀请 ${max} 人。`
    },
    answer: '你参加吗？',
    answers: { yes: '参加', no: '不参加', maybe: '可能' },
    description: '说明',
    descriptionHint: '添加说明',
    save: '保存更改',
    saving: '正在保存…',
    cancel: '取消',
    failed: (reason) => `未能保存：${reason}`
  },
  agenda: {
    title: '你的日程',
    groups: { thisWeek: '本周', thisMonth: '本月', later: '以后' },
    recent: '最近结束',
    loading: '正在加载日程…',
    empty: '暂时没有即将到来的日程。',
    failed: '未能加载日程。',
    retry: '重试',
    today: '今天',
    tomorrow: '明天',
    yesterday: '昨天',
    open: (title) => `查看并编辑日程“${title}”的详情`,
    count: (n) => (n > 0 ? `${n} 个即将到来的日程` : '没有即将到来的日程')
  },
  intents: {
    LIST_EVENTS: '查看日程',
    CREATE_EVENT: '新建日程',
    UPDATE_EVENT: '修改日程',
    DELETE_EVENT: '删除日程',
    CHECK_AVAILABILITY: '查询空闲时间',
    SHOW_EVENT: '查看日程',
    CONFIRM_ACTION: '已确认',
    REJECT_ACTION: '已取消',
    CHAT: '聊天',
    UNKNOWN: '没听懂',
    ERROR: '错误'
  },
  input: {
    label: '命令',
    placeholder: '询问日程，或输入要安排的事…',
    llmPlaceholder: '问任何问题，或输入要安排的事…',
    signedOutPlaceholder: '请先登录…',
    send: '发送',
    sending: '正在发送…',
    enterHint: '发送',
    newLineHint: '换行'
  },
  samples: {
    title: '可以这样说',
    fill: (text) => `填入：${text}`,
    items: [
      '明天我有什么安排？',
      '明天上午九点安排小组会议',
      '周五下午我什么时候有空？',
      '把明天上午的小组会议改到十点'
    ],
    llmItems: [
      '明天我有什么安排？',
      '安排接下来两周的托业复习，每晚一小时',
      '写一封这周五请假的邮件',
      '翻译成英文：下周见',
      '明天上午九点安排小组会议'
    ]
  },
  mic: {
    start: '开始聆听',
    stop: '停止聆听',
    opening: '正在打开…',
    signInFirst: '请先登录',
    denied: '没有麦克风权限。请在设备设置中允许应用使用麦克风。',
    missing: '找不到麦克风。请连接麦克风后重试。',
    busy: '其他应用正在使用麦克风。',
    failed: '无法启动麦克风。',
    unsupported: '此设备不支持录音。'
  },
  wake: {
    call: (phrase) => `说“${phrase}”唤醒`,
    micStaysOn: '等待唤醒时麦克风保持开启',
    localOnly: '唤醒之前只在本机聆听',
    notInstalled: '尚未安装本机语音模型（pnpm stt:model）'
  },
  voice: {
    title: '语音',
    status: '语音状态',
    level: '音量',
    states: {
      idle: ['麦克风已就绪', '点击麦克风图标即可用语音下达命令'],
      initializing: ['正在启动…', '正在准备语音检测'],
      listening: ['正在聆听', '尚未检测到语音'],
      speaking: ['正在录音', '检测到语音'],
      'speech-ended': ['录音完成', '可以说下一条命令'],
      transcribing: ['正在识别…', '把语音转换成文字'],
      processing: ['正在处理…', '正在操作日历'],
      'speaking-assistant': ['助手正在说话', '麦克风暂停，以免录到扬声器的声音'],
      success: ['完成', '日历操作已完成'],
      error: ['语音错误', '操作未能完成'],
      signedOut: ['未登录', '登录后即可用语音下达命令']
    },
    asleep: (phrase) => ['等待唤醒', `说“${phrase}”即可下达命令`],
    awake: (idle) => ['正在聆听', `静默 ${idle}后恢复等待唤醒`],
    nothingHeard: '没有识别到内容。',
    requestFailed: '无法处理请求。',
    recognitionFailed: '无法识别语音。',
    startFailed: '无法启动语音检测。',
    recognizing: '正在识别语音…',
    executing: '正在执行命令…',
    details: '详情',
    hideDetails: '隐藏详情',
    clear: '清除',
    clearHint: '清除语音命令内容',
    reading: '正在朗读',
    stopReading: '停止朗读',
    stopReadingHint: '停止朗读回复',
    replay: '重听',
    replayHint: '再听一遍回复',
    latency: '各步骤耗时',
    steps: {
      stt: '识别',
      agent: '助手',
      firstSentence: '首句',
      firstAudio: '首个声音',
      tts: '朗读',
      total: '总计'
    },
    serverVoice: '服务器默认语音',
    noVoice: '系统中没有可用的语音。',
    otherVoice: (voice) => `系统没有中文语音，正在使用默认语音：${voice}。`,
    to: '到',
    spelled: (text) => text
  },
  conversations: {
    title: '对话',
    start: '新对话',
    periods: { today: '今天', yesterday: '昨天', week: '过去 7 天', older: '更早' },
    untitled: '未命名的对话',
    loading: '正在加载对话…',
    none: '还没有对话。',
    failed: '无法加载对话。',
    more: '加载更多对话',
    retry: '重试',
    loadingMessages: '正在加载消息…',
    messagesFailed: '无法加载之前的消息。',
    gone: '这个对话已不存在。',
    remove: (title) => `删除对话“${title}”`,
    removeTitle: '删除这个对话？',
    removeText: '其中的消息无法恢复，您的日历不受影响。',
    removeConfirm: '删除',
    cancel: '取消'
  },
  tour: {
    label: '使用指南',
    start: '开始',
    later: '以后再说',
    next: '继续',
    finish: '完成',
    skipStep: '跳过这一步',
    close: '退出指南',
    mute: '关闭指南语音',
    unmute: '打开指南语音',
    fill: '填入示例',
    steps: {
      signIn: {
        title: '请先登录',
        text: '请点击发亮的按钮登录，之后指南会继续。',
        waiting: '请在刚打开的浏览器中登录，然后回到这里。'
      },
      welcome: {
        title: '欢迎！',
        text: '这是你的日历助手。说话或者打字都行，助手会帮你安排、修改和查看日程。请跟着屏幕上发亮的地方操作，大约只需一分钟。'
      },
      model: {
        title: '为助手选择 AI',
        text: '首先，请为助手选择 AI。请点击发亮的设置按钮。',
        cloud: (name) => `助手正在使用 ${name}，这是一个在线 AI。可以在设置的 AI 模型页中更改。`,
        local: (name) =>
          `助手正在使用 ${name}，这是一个在本机运行的 AI。可以在设置的 AI 模型页中更改。`,
        noRuntime: (name) =>
          `助手已选择 ${name}，但本机的 Ollama 尚未运行，所以这个 AI 还无法回答。请点击发亮的设置按钮，在 AI 模型页中打开 Ollama 或选择云端。`
      },
      sample: {
        title: '一句话就行',
        text: '想做什么，直接告诉助手就行。请点击发亮的例子试一试。'
      },
      write: {
        title: '一句话就行',
        text: '请在这里输入你的需要，或使用示例，然后点击发送。'
      },
      send: {
        title: '发给助手',
        text: '句子已经在输入框里了。现在请点击发送。',
        waiting: '助手正在回答…'
      },
      answer: {
        title: '回答在这里',
        text: '助手会在聊天区回答。是否朗读回答，可以在设置的声音页中选择。'
      },
      mic: {
        title: '用说话代替打字',
        text: '现在用语音试试。请点击发亮的麦克风。',
        opening: '正在打开麦克风…',
        say: '助手正在听。请说：',
        working: '助手正在处理你说的话…',
        failed: (reason) => `${reason}你可以点击麦克风重试，或跳过这一步。`
      },
      micOff: {
        title: '关闭麦克风',
        text: '助手听到了，并在聊天区回答了你。说完后，请点击四个圆点关闭麦克风。'
      },
      wake: {
        title: '不用点击也能唤醒',
        text: (phrase) => `勾选这里后，只要说“${phrase}”，助手就会开始听。`,
        on: (phrase) => `已打开。应用开着时，先说“${phrase}”，再说你的需要。`
      },
      agenda: {
        title: '你的日程',
        text: '你的日程在这里，分为本周、本月和以后。刚过去的日程在最后。点击一个就能查看或修改。'
      },
      conversations: {
        title: '你的对话',
        text: '需要时，点击这个按钮就能查看以前的对话，还可以重新打开一个并继续。'
      },
      settings: {
        title: '设置',
        text: '颜色、背景、朗读和麦克风，都可以在设置里修改。想再看一次指南，请打开通用页。祝你使用愉快！'
      }
    }
  },
  help: {
    title: '帮助',
    about:
      '选择一个指南：应用会让要点击的地方发亮，在您的真实日历上一步步带您完成。随时按 Esc 退出。',
    sections: {
      start: '入门',
      calendar: '创建和查看日程',
      voice: '语音',
      chats: '对话',
      settings: '设置',
      advanced: '进阶'
    },
    practice: {
      send: '句子已在输入框中。请点击发送或按 Enter。',
      waiting: '助手正在回答…',
      choose: '助手请您选择一项。请在回答中点击正确的一项。',
      confirmTitle: '确认',
      confirm: '助手复述一遍，等您同意后才保存。请点击确认，或说“好的”。',
      failed: '这次没有成功。请再试一次，或点击“跳过这一步”。',
      more: '助手还需要一个信息。请回答它的问题。'
    },
    guides: {
      tour: {
        name: '新用户指南',
        about: '大约一分钟，走一遍应用的主要部分。'
      },
      model: {
        name: '为助手选择 AI',
        about: '云端：使用免费的 API 密钥；本地：直接在本机运行。'
      },
      create: {
        name: '一句话创建日程',
        about: '一句话说清做什么、何时、何地、提前提醒和颜色。',
        steps: {
          say: {
            title: '一句话说完整',
            text: '像对人说话一样，说或输入一句话：做什么、什么时候、在哪里、提前多久提醒、什么颜色。试试示例句。',
            example: '安排明天下午三点的项目组会，地点图书馆，提前30分钟提醒，标成红色'
          },
          answer: {
            title: '每一部分都分好了',
            text: '助手分出标题、时间、地点、提醒和颜色，并写入日历。用语音说时，助手会先复述，等您说“好的”再写入。'
          },
          agenda: {
            title: '新日程在这里',
            text: '刚创建的日程显示在“你的日程”中。这是真实的日程：不需要时说“删除项目组会”。'
          }
        }
      },
      missingTime: {
        name: '没说时间时',
        about: '助手不会猜，而是询问，并给出空闲时间。',
        steps: {
          say: {
            title: '没有时间的日程',
            text: '试着创建一个没说时间的日程。',
            example: '后天安排看牙医'
          },
          choose: {
            title: '选择一个时间',
            text: '助手询问时间并列出空闲时段。请点击一个。下次也可以直接说或输入时间，例如“上午九点”。'
          },
          answer: {
            title: '已创建',
            text: '日程已放在您选择的时间。助手会按事情理解时间：晚饭的“七点”是晚上七点。'
          }
        }
      },
      ask: {
        name: '查看日程和空闲时间',
        about: '问明天有什么安排、哪个时间有空。',
        steps: {
          day: {
            title: '查询某一天的日程',
            text: '像问秘书一样问助手。',
            example: '我明天有什么安排？'
          },
          dayAnswer: {
            title: '日程列表',
            text: '助手按时间列出那天的日程。也可以问“明天第一个日程是什么？”。'
          },
          free: {
            title: '询问是否有空',
            text: '现在问某个时间是否有空。',
            example: '明天下午三点我有空吗？'
          },
          freeAnswer: {
            title: '有空还是没空',
            text: '助手会告诉您是否有空，没空时会说是哪个日程。问整个上午也可以：“后天上午我有空吗？”'
          }
        }
      },
      change: {
        name: '改时间、改主意、删除',
        about: '对刚创建的日程，简单说一句就行；助手修改前会先跟您确认。',
        steps: {
          create: {
            title: '先创建一个日程',
            text: '先创建一个日程，用来试着改时间和删除。',
            example: '后天早上八点和小南喝咖啡'
          },
          move: {
            title: '简短地改时间',
            text: '不用再说名称：助手知道您说的是哪个日程。',
            example: '改到十点'
          },
          confirmMove: {
            title: '确认',
            text: '助手复述更改并等您同意。请点击确认，或说“好的”。如果正在用麦克风，也可以直接说别的时间，例如“不对，改到十一点”。'
          },
          remove: {
            title: '改主意了',
            text: '现在取消这个日程。',
            example: '取消这个日程'
          },
          confirmRemove: {
            title: '安全删除',
            text: '删除前助手总会再问一次。要删除就点击确认，想保留就点击取消。'
          },
          done: {
            title: '完成',
            text: '您的日历恢复原样。有多个同名日程时，助手会问您指的是哪一个。'
          }
        }
      },
      details: {
        name: '查看和编辑详情',
        about: '手动修改标题、时间、地点、备注、颜色、提醒。',
        steps: {
          open: {
            title: '点击一个日程',
            text: '在“你的日程”中点击一个日程，详情会打开：修改标题、时间、地点、备注、颜色、提醒、重复或参加者，然后点击保存更改。还没有日程？先做“一句话创建日程”。'
          }
        }
      },
      speak: {
        name: '用语音代替打字',
        about: '点击麦克风、说话，然后关闭麦克风。'
      },
      wake: {
        name: '不用点击就能呼叫助手',
        about: '打开唤醒词，之后直接呼叫即可。'
      },
      reader: {
        name: '选择朗读声音',
        about: '内置的 Piper，或用您自己的密钥使用 Gemini 语音；还可以调语速和扬声器。',
        steps: {
          open: {
            title: '设置，声音',
            text: '请点击发亮的设置按钮。应用会打开“声音”页：选择朗读引擎（Piper 或 Gemini）、朗读语音、朗读速度和扬声器，然后点击试听。'
          }
        }
      },
      microphone: {
        name: '选择并测试麦克风',
        about: '选择麦克风和降噪，检查应用能否听清。',
        steps: {
          open: {
            title: '设置，麦克风',
            text: '请点击发亮的设置按钮。应用会打开“麦克风”页：选择一个麦克风，然后点击测试麦克风并说几句话，看音量条是否变化。'
          }
        }
      },
      conversations: {
        name: '回到以前的对话',
        about: '查看以前的对话并继续。',
        steps: {
          open: {
            title: '点击对话',
            text: '请点击发亮的按钮。面板列出以前的对话，每个都有标题和日期。点击一个打开并继续，或点击新对话。'
          }
        }
      },
      google: {
        name: '连接 Google 日历',
        about: '让助手读取和写入您的 Google 日历。',
        steps: {
          open: {
            title: '设置，日历',
            text: '请点击发亮的设置按钮。应用会打开“日历”页：点击连接 Google 并在浏览器中同意。这里也可以设置时区和日程的默认时长。'
          }
        }
      },
      language: {
        name: '更改语言',
        about: '越南语、英语或中文。',
        steps: {
          open: {
            title: '设置，通用',
            text: '请点击发亮的设置按钮。应用会打开“通用”页：选择语言。界面、唤醒词、回答和朗读声音都会随之改变。'
          }
        }
      },
      appearance: {
        name: '更改外观',
        about: '浅色或深色、主题颜色、背景、字号。',
        steps: {
          open: {
            title: '设置，外观',
            text: '请点击发亮的设置按钮。应用会打开“外观”页：选择浅色或深色、主题色、背景图片、面板透明度和文字大小。'
          }
        }
      },
      feedback: {
        name: '反馈与报错',
        about: '向开发团队发送建议或错误报告。',
        steps: {
          open: {
            title: '设置，反馈',
            text: '请点击发亮的设置按钮。应用会打开“反馈与报错”页：写下您想说的话，然后点击发送。'
          }
        }
      },
      many: {
        name: '一句话，多个日程',
        about: '一句话里的两个时间会生成两个日程，然后一次修改两个。',
        steps: {
          say: {
            title: '一句话两个时间',
            text: '在同一句话里说两个时间。',
            example: '明天上午十点和下午三点去银行办事'
          },
          answer: {
            title: '两个日程',
            text: '助手创建了两个日程，每个时间一个。'
          },
          both: {
            title: '同时修改两个',
            text: '现在说“两个”：助手知道指的是刚创建的两个日程。',
            example: '两个都提前15分钟提醒'
          },
          bothAnswer: {
            title: '两个都已修改',
            text: '两个日程都会提前15分钟提醒。不需要时说“删除去银行办事”并选择两个。'
          }
        }
      },
      repeat: {
        name: '重复日程',
        about: '每周的日程、限定次数、改一次还是全部。',
        steps: {
          say: {
            title: '每周的日程',
            text: '说出星期几和时间。',
            example: '每周一、三、五晚上七点上英语课'
          },
          limit: {
            title: '限定次数',
            text: '现在让它只重复10次。',
            example: '上英语课重复10次'
          },
          confirm: {
            title: '确认',
            text: '点击确认，或说“好的”。'
          },
          done: {
            title: '改一次还是全部',
            text: '修改或删除重复日程时，助手会问：只改这一次还是全部？不需要时说“删除英语课”。'
          }
        }
      },
      complete: {
        name: '多轮对话创建完整日程',
        about: '先创建日程，再补充地点、颜色、提醒和备注；助手把它们都放进同一个日程。',
        steps: {
          create: {
            title: '先说做什么和时间',
            text: '不用一次说完。先说做什么、时间和一条备注。',
            example: '明天上午十一点安排给客户打电话，备注：准备报价'
          },
          place: {
            title: '补充地点和颜色',
            text: '现在为这个日程补充地点和颜色。',
            example: '把给客户打电话的地点改成A会议室，颜色改成绿色'
          },
          confirmPlace: {
            title: '确认',
            text: '助手复述更改。点击确认，或说“好的”。'
          },
          remind: {
            title: '添加提醒',
            text: '现在在通话前加一个通知。',
            example: '给客户打电话提前15分钟提醒'
          },
          confirmRemind: {
            title: '确认',
            text: '点击确认，或说“好的”。'
          },
          note: {
            title: '用自己的话补充备注',
            text: '说得长、绕一点也没关系：助手会找到日程，把内容加在原有备注之后，不会覆盖。',
            example: '明天给客户打电话那个日程，帮我在备注里加上我要带手机'
          },
          confirmNote: {
            title: '确认',
            text: '点击确认，或说“好的”。'
          },
          look: {
            title: '完整的日程',
            text: '日程现在有时间、地点、颜色、提醒和两条备注。在“你的日程”中点击它即可查看。使用 Google 日历时还可以添加参加者和 Google Meet，例如“邀请 lan@example.com 参加给客户打电话的日程”。'
          }
        }
      }
    }
  },
  settings: {
    loading: '正在加载设置…',
    loadFailed: '无法加载账户设置。本机设置仍可使用。',
    reload: '重新加载',
    saving: '正在保存…',
    saved: '已保存。',
    cancel: '取消',
    working: '正在处理…',
    tabList: '设置分类',
    tabs: {
      general: '通用',
      appearance: '外观',
      speech: '声音',
      microphone: '麦克风',
      ai: 'AI 模型',
      calendar: '日历',
      account: '账户',
      feedback: '反馈与报错',
      about: '关于'
    },
    systemDevice: '系统默认设备',
    device: (n: number): string => `设备 ${n}`,
    deviceMissing: '所选设备',
    deviceMissingHint: '所选设备已断开，目前使用默认设备。',
    general: {
      language: '语言',
      languageHint: '助手只用这种语言聆听、回答和朗读，界面也会随之切换。',
      window: '窗口',
      alwaysOnTop: '窗口始终置顶',
      alwaysOnTopHint: '助手窗口不会被其他窗口遮住。',
      help: '帮助',
      tour: '使用指南',
      tourHint: '再看一次逐步引导，就像第一次打开应用时那样。',
      tourRun: '查看指南'
    },
    appearance: {
      sample: {
        question: '我明天有什么安排？',
        answer: '明天 9 点有小组会议。',
        button: '查看详情'
      },
      colours: '颜色',
      theme: '模式',
      themes: { system: '跟随系统', light: '浅色', dark: '深色' },
      palette: '主题色',
      palettes: {
        jade: '碧玉',
        leaf: '绿叶',
        ocean: '海洋',
        indigo: '靛蓝',
        lavender: '薰衣草',
        rose: '玫瑰',
        honey: '蜂蜜',
        stone: '石墨',
        picture: '跟随背景',
        own: '自定义'
      },
      hue: '色调',
      backdrop: '背景图片',
      picture: '选择图片',
      backdrops: {
        none: '无',
        silk: '丝带',
        hills: '山峦',
        sea: '傍晚的海',
        sky: '天空',
        leaves: '绿叶',
        aurora: '极光',
        own: '我的图片'
      },
      pick: '选择图片…',
      pickAnother: '更换图片…',
      removePicture: '删除图片',
      pictureHint: '你的图片只保存在本机。',
      pictureSet: '已设为背景。',
      pictureRemoved: '图片已删除。',
      pictureProblems: {
        unreadable: '无法打开此文件。请选择 JPG、PNG 或 WebP 图片。',
        tooLarge: '图片太大。请选择 40 MB 以下的图片。',
        notKept: '无法在本机保存这张图片。'
      },
      blur: '模糊度',
      strength: '图片浓度',
      boxGlass: '面板透明度',
      messageGlass: '消息透明度',
      glassHint: '超过 60% 时图片更清晰，但文字可能较难阅读。',
      display: '显示',
      textSize: '文字大小',
      textSizes: { 90: '小', 100: '标准', 115: '大', 130: '特大' },
      animations: '动画效果',
      reset: '初始外观',
      resetHint: '你的图片会保留，可以再次选用。',
      resetRun: '恢复',
      resetDone: '已恢复。'
    },
    speech: {
      answers: '回答',
      speak: '何时朗读回答',
      speakModes: {
        always: '始终朗读',
        voice: '仅在我用语音下达指令时',
        never: '不朗读'
      },
      voiceTitle: '语音与声音',
      engine: {
        label: '朗读引擎',
        names: { piper: 'Piper', gemini: 'Gemini' },
        about: { piper: '内置，免费', gemini: '使用您的 API 密钥' },
        toGoogle: '朗读的内容会发送给 Google，并计入 Gemini 密钥的配额。',
        noKey: '需要 Gemini API 密钥。请在“AI 模型”标签页中添加。',
        addKey: '打开“AI 模型”标签页',
        off: '此服务器尚未启用 Gemini 语音。',
        noPiper: '服务器尚未安装 Piper 语音。',
        chosenNoKey: '已选择 Gemini，但还没有密钥，所以暂时由 Piper 朗读。',
        spokeBy: (engine: string): string => `刚才由 ${engine} 朗读。`
      },
      fallback: {
        'no-key': '由 Piper 代替 Gemini 朗读：还没有 Gemini API 密钥。',
        quota: '由 Piper 代替 Gemini 朗读：Gemini 密钥的配额已用完。',
        refused: '由 Piper 代替 Gemini 朗读：Google 不接受这个 Gemini 密钥。',
        unavailable: '由 Piper 代替 Gemini 朗读：Gemini 无法朗读。'
      },
      voice: '朗读语音',
      defaultVoice: '默认语音（Piper）',
      savedVoice: (id: string): string => `已保存的语音：${id}`,
      voicesLoading: '正在加载语音列表…',
      voicesFailed: '无法加载语音列表。',
      voicesNone: '没有可选的语音。',
      voiceMissing: '已保存的语音不在当前列表中。',
      voicesReload: '重新加载语音列表',
      rate: '朗读速度',
      volume: '音量',
      speaker: '扬声器',
      speakerHint: '系统语音始终通过默认扬声器播放。',
      preview: '试听',
      previewHint: '用当前选择的语音、速度、音量和扬声器试听。',
      stopPreview: '停止',
      sample: '你好，我会用这个声音为您朗读日程。',
      otherVoice: '所选语音暂时无法使用，服务器改用了其他语音。',
      systemVoice: '服务器没有语音，应用改用系统语音。',
      previewFailed: (reason: string): string => `无法试听：${reason}`,
      sounds: {
        title: '提示音',
        about: '每件事都有自己的声音，不用看屏幕也能知道。点击名称即可试听。',
        volume: '提示音音量',
        groups: {
          answerSounds: '助理回答时',
          touchSounds: '您操作时',
          chimes: '麦克风开始和停止收听时'
        },
        listen: (name: string): string => `试听：${name}`,
        names: {
          reply: '回答',
          created: '已创建日程',
          updated: '已修改日程',
          deleted: '已删除日程',
          question: '向您提问',
          problem: '无法完成',
          sent: '发送消息',
          tap: '按钮',
          on: '开启',
          off: '关闭',
          cloud: '切换到云端',
          local: '切换到本地',
          listening: '开始收听',
          waiting: '停止收听'
        }
      }
    },
    microphone: {
      input: '录音设备',
      device: '麦克风',
      test: '测试麦克风',
      testHint: '开始后说几句话，音量条应随您的声音变化。',
      stopTest: '停止测试',
      level: '麦克风音量',
      noiseSuppression: '降低背景噪音',
      autoGain: '自动调节说话音量',
      calling: '唤醒助手',
      wake: '等待唤醒词',
      wakeHint: '等待时麦克风保持开启。在您说出唤醒词之前，声音只在本机处理。',
      wakePhrase: '唤醒词',
      wakePhraseHint: (example: string): string => `每种语言有各自的唤醒词，默认是“${example}”。`,
      wakePhraseSave: '保存唤醒词',
      wakePhraseReset: '使用默认唤醒词',
      wakePhraseFailed: '无法检查这个唤醒词，请重试。',
      wakePhraseProblems: {
        'too-short': '唤醒词太短，容易误触发。请使用至少 3 个音节。',
        'too-long': '唤醒词太长。请最多使用 6 个词。',
        'wrong-script': '唤醒词必须用中文书写，只能包含汉字。',
        'unknown-word': '本机不知道这个词的读音，请换一个词。'
      },
      awake: '静默多久后停止聆听',
      awakeHint: '之后助手会重新等待唤醒词。',
      shortcut: '全局快捷键',
      shortcutHint: '开始或停止聆听，在其他应用中也有效。',
      shortcutNone: '不使用',
      shortcutTaken: '其他应用正在使用这个快捷键，请换一个。'
    },
    ai: {
      guide: {
        title: '为助手选择 AI',
        about:
          '助手需要一个 AI 来理解您说的话。云端在网上运行，需要一个免费的密钥。本地直接在本机运行，无需密钥，但电脑要足够强。',
        cloud: {
          title: '免费获取 Gemini API 密钥',
          open: '打开 Google AI Studio',
          steps: {
            open: '打开 Google AI Studio 页面。',
            signIn: '用您的 Google 账号登录。第一次访问时，请同意 Google 的条款。',
            create: '点击右上角的“Create API key”。如果列表里已经有密钥，直接用它即可。',
            copy: '点击密钥旁边的复制图标。'
          },
          pictures: {
            open: '示意图：点击这里的按钮，浏览器会打开 Google AI Studio。',
            signIn: '示意图：选择您的 Google 账号，然后同意条款。',
            create: '示意图：API Keys 页面右上角的 Create API key 按钮。',
            copy: '示意图：密钥所在行末尾的复制图标。'
          },
          callout: '点击这里',
          paste: '在这里粘贴密钥',
          pasteHint: (save: string): string => `把密钥粘贴到这里，然后点击“${save}”`,
          notesTitle: '注意',
          notes: {
            wait: '新密钥可能要等大约 1 分钟才能使用。如果被拒绝，请稍等片刻再试。',
            privacy: '使用免费版时，Google 可能会用您发送的内容来改进其产品。',
            account: '学校或公司的账号可能无权创建密钥，这时请使用个人 Gmail 账号。'
          }
        }
      },
      engine: {
        title: '回答您的模型',
        cloud: '云端',
        local: '本地',
        cloudAbout: '网络上的大模型',
        localAbout: '直接在本机运行',
        inUse: '正在使用',
        choose: '点击使用',
        noKey: '还没有 API 密钥',
        noModel: '尚未下载',
        downloading: (percent: number): string => `正在下载：${percent}%`
      },
      title: '在线 LLM（您的 API 密钥）',
      about:
        'Gemini、ChatGPT、Claude、OpenRouter 或 DeepSeek 的大模型。除了日程，助手还能回答问题、写作、翻译、计算、一次规划多个日程，并为您的对话生成简短的标题。',
      provider: '服务商',
      withKey: (provider: string): string => `${provider} · 已有密钥`,
      active: (model: string): string => `已开启（${model}）。`,
      inactive: 'LLM 已关闭：助手只能理解内置的日程句式。添加您的 API 密钥即可开启。',
      otherActive: (active: string): string => `正在使用 ${active}。`,
      switchTo: (active: string, provider: string): string =>
        `正在使用 ${active}。添加 ${provider} 的 API 密钥即可切换。`,
      rulesOnly: '此服务器不使用 AI 理解指令。',
      key: (provider: string): string => `${provider} API 密钥`,
      keyPlaceholder: '在此粘贴 API 密钥',
      getKey: (provider: string): string => `在 ${provider} 获取密钥`,
      savedKey: (last: string): string => `已保存的密钥：…${last}。`,
      recognized: (provider: string): string => `这是 ${provider} 的密钥，已自动选择 ${provider}。`,
      stored: (provider: string): string =>
        `密钥会向 ${provider} 验证，在服务器上加密保存，且不再显示。消息和回答会发送给 ${provider}，并计入此密钥的配额；为了给以前的对话生成标题，其中的消息也会发送。LLM 不会收到您日历中已有的内容。`,
      geminiVoices:
        '保存密钥不会更改朗读语音。若要使用 Gemini 的语音，请在“声音”标签页中选择 Gemini；之后朗读的内容也会发送给 Google。',
      saveKey: '保存密钥',
      replaceKey: '更换密钥',
      checking: '正在验证密钥…',
      keySaved: '密钥有效，已保存。',
      keyLoading: '正在读取密钥状态…',
      keyLoadFailed: '无法读取密钥状态。',
      model: '模型',
      defaultModel: (model: string): string => `${model}（默认）`,
      test: '密钥是否仍然可用',
      testHint: (provider: string): string => `用已保存的密钥向 ${provider} 发送一个很短的问题。`,
      testRun: '检查',
      testing: (provider: string): string => `正在询问 ${provider}…`,
      results: {
        ok: '密钥工作正常。',
        refused: '服务商不再接受此密钥，请更换。',
        quota: '密钥的配额或余额已用完。在恢复之前，助手只能理解内置句式。',
        'no-model': '此密钥无法使用所选的模型，请更换模型。',
        unavailable: '服务商目前无法回答，请稍后再试。'
      },
      remove: '删除已保存的密钥',
      removeHint: '在添加新密钥之前，LLM 会保持关闭。',
      removeHintOther: '助手将改用您保存的其他密钥。',
      removeKey: '删除密钥',
      keyRemoved: '密钥已删除。',
      local: {
        title: '本机 SLM（本地运行）',
        summary:
          '选择一个小模型，只需下载一次。它在本机运行，不需要 API 密钥，消息不会发送给任何 AI 服务商。因为模型较小，遇到难题时比在线 LLM 更容易出错；在有独立显卡的电脑上运行最快。',
        models: {
          'qwen3.5:2b': '最轻，适合配置较低的电脑。长句更容易出错。',
          'qwen3.5:4b': '推荐：速度与准确度兼顾。',
          'gemma3:4b': 'Google 的小模型。',
          'qwen3.5:9b': '这里最大的模型，需要性能较强的电脑。'
        },
        about: (size: string, model: string): string => `${size} · ${model}`,
        noRuntime: '下载并运行以下模型的免费应用。请安装或打开 Ollama，这里会自动识别。',
        getRuntime: '下载 Ollama',
        withRuntime: (size: string): string =>
          `第一次下载时，应用会同时下载在本机运行模型的 Ollama（${size}）。`,
        download: '下载',
        progress: (percent: number, done: string, size: string): string =>
          `正在下载：${percent}%（${done} / ${size}）`,
        progressHint: '可以关闭设置，下载会继续。完成后会自动开启。',
        progressHintOther: '可以关闭设置，下载会继续。完成后点击“使用”即可换成此模型。',
        cancelDownload: '取消下载',
        problems: {
          'disk-full': '磁盘空间不足，无法下载模型。',
          outdated: '本机的 Ollama 版本太旧，不支持此模型。请更新 Ollama 后重新下载。',
          'download-failed': '模型没有下载完。再次点击下载即可继续。'
        },
        on: '你说的每句话都由这个模型理解：有独立显卡时需要几秒，没有时会慢得多。只有回答助手正在等待的问题（如“是”或“否”）和对刚建立的日程的快速更正（如“不对，4点”）会立即处理。',
        memory: {
          loaded: '正在使用，已加载到内存。',
          loading: '正在使用，正在加载到内存…',
          empty: '正在使用。您提问时会加载模型。'
        },
        off: '已下载。',
        use: '使用',
        useModel: (model: string): string => `使用 ${model}`,
        instead: '正在使用本地模型。在“回答您的模型”中选择“云端”即可使用在线 LLM。',
        test: (model: string): string => `试用 ${model}`,
        testHint: '在本机向模型提一个简短的问题，使用云端模型时也可以试。',
        testRun: '试一试',
        testing: (model: string): string =>
          `正在询问 ${model}… 第一次需要把模型加载到内存，会慢一些。`,
        testOk: (model: string, seconds: string, reply: string): string =>
          `${model} 用 ${seconds} 秒回答：“${reply}”`,
        testProblems: {
          'no-runtime': 'Ollama 似乎没有运行。请打开 Ollama 后重试。',
          'not-installed': '本机还没有这个模型，请先下载。',
          'no-answer': '模型没有回答。请重试，或重新启动 Ollama。'
        },
        removeHint: (model: string, size: string): string =>
          `删除 ${model} 可释放约 ${size}。使用同一个 Ollama 的其他应用也将无法使用此模型。`,
        removeButton: '删除',
        removeFailed: '未能删除模型，请重试。'
      },
      hardware: {
        checking: '正在检查本机配置…',
        failed: '无法读取本机的配置。',
        machine: (ram: string, cpu: string, gpu: string, disk: string): string =>
          `本机配置：内存 ${ram}，CPU ${cpu}，${gpu}，磁盘可用空间 ${disk}。`,
        unknown: '未知',
        threads: (count: string): string => `${count} 线程`,
        gpu: (name: string, memory: string): string => `${name} 显卡（${memory}）`,
        someGpu: (memory: string): string => `显卡（${memory}）`,
        gpuMemoryUnknown: '显存未知',
        gpuShared: '与内存共用',
        noGpu: '没有独立显卡',
        gpuUnknown: '显卡未知',
        fitFor: '在本机上：',
        fit: {
          good: '适合',
          slow: '能运行但较慢',
          'too-weak': '内存不足',
          'no-room': '磁盘空间不足',
          unknown: '尚不确定'
        },
        fits: '各模型与本机的匹配程度',
        recommended: '最适合本机',
        installed: (model: string): string => `${model} 已在本机上。`,
        inUse: (model: string): string => `正在使用 ${model}。`,
        downloading: (model: string, percent: number): string => `正在下载 ${model}：${percent}%。`,
        tooWeak: '本机性能不足，无法在本机运行 AI。建议使用云端。',
        useCloud: '使用云端',
        slow: '本机没有足够强的显卡，AI 将在 CPU 上运行：每次回答可能需要 10 到 20 秒。云端更快。',
        noRoom: (free: string, need: string): string =>
          `磁盘只剩 ${free} 可用空间，不够下载任何模型：至少需要 ${need}。请清理磁盘。`,
        noRuntime:
          '在本机运行 AI 的免费程序 Ollama 尚未运行。请打开 Ollama；如果本机还没有，请下载并安装。这里会自动识别。'
      }
    },
    calendar: {
      source: '正在使用的日历',
      google: 'Google 日历',
      googleOn: (email: string): string => `正在使用 ${email} 的 Google 日历。`,
      googleLost: '访问权限已失效。请重新连接以继续使用 Google 日历。',
      googleOff: '您正在使用应用内置日历。',
      googleUnavailable: '此服务器未启用 Google 登录。您正在使用应用内置日历。',
      connect: '连接 Google',
      reconnect: '重新连接',
      connecting: '请在浏览器中完成登录…',
      disconnect: '断开连接',
      disconnectText: '应用将改用内置日历。Google 上的日程不会被删除。',
      events: '日程',
      timeZone: '日历时区',
      timeZoneRegions: {
        Asia: '亚洲',
        Europe: '欧洲',
        America: '美洲',
        Africa: '非洲',
        Australia: '澳大利亚',
        Pacific: '太平洋',
        Atlantic: '大西洋',
        Indian: '印度洋',
        Antarctica: '南极洲',
        Arctic: '北极',
        Other: '其他'
      },
      length: '默认时长',
      lengthHint: '当您没有说明日程多长时使用。通话和喝咖啡最多 30 分钟。',
      confirmation: '修改、删除或用语音创建日程前先询问',
      confirmationOn: '助手会先等您确认，再更改日历。',
      confirmationOff: '助手会直接更改日历，不再询问。'
    },
    account: {
      profile: '当前登录',
      signOut: '退出登录',
      signOutHint: '仅限本机。',
      signOutAll: '在所有设备上退出登录',
      signOutAllHint: '其他设备将在几分钟内需要重新登录。',
      signOutAllText: '本机也会立即退出登录。',
      signOutAllConfirm: '全部退出',
      data: '您的数据',
      export: '下载您的数据',
      exportHint: '一个 JSON 文件，包含个人资料、设置、内置日历和对话历史。',
      exportRun: '下载',
      exported: '文件已保存。',
      clear: '删除全部对话历史',
      clearHint: '日历中的日程不会被删除。',
      clearText: '对话删除后无法恢复。',
      clearRun: '删除历史',
      cleared: '对话历史已全部删除。',
      remove: '删除账户',
      removeHint: '永久删除账户、内置日历、对话历史和已保存的 API 密钥。',
      removeText: (email: string): string =>
        `此操作无法撤销。Google 上的日程不会被删除。请输入 ${email} 以确认。`,
      removeRun: '永久删除',
      emailLabel: '您的邮箱'
    },
    feedback: {
      about: '发送给开发团队，并附上你的账户邮箱，方便团队回复。',
      kind: '类型',
      kinds: { idea: '建议', bug: '报告问题' },
      message: '内容',
      ask: {
        idea: '你希望应用增加或改进什么？',
        bug: '你做了什么操作，应用出现了什么情况？'
      },
      full: (max: number): string => `已达到 ${max} 个字符的上限。`,
      details: '附上技术信息',
      detailsHint: '有助于更快找到原因。不包含聊天内容、日程或 API 密钥。',
      reading: '正在读取…',
      version: '版本',
      system: '操作系统',
      language: '语言',
      model: 'AI 模型',
      noModel: '没有或未知',
      errors: '最近的错误',
      noErrors: '无',
      send: '发送',
      sending: '正在发送…',
      sent: '已发送，谢谢！',
      copy: '复制后用其他方式发送'
    },
    about: {
      app: '应用',
      version: '版本',
      server: '服务器',
      connection: '连接',
      checking: '正在检查连接…',
      online: (ms: number): string => `已连接，响应时间 ${ms} 毫秒。`,
      check: '再次检查',
      localSpeech: '在本机识别唤醒词',
      installed: '已为当前语言安装。',
      reset: '重置本机设置',
      resetHint: '将本机的外观、朗读、麦克风、唤醒词和快捷键恢复为初始值。账户设置保持不变。',
      resetText: '本机当前的选择和你添加的背景图片将会丢失。',
      resetRun: '重置',
      resetDone: '已重置。'
    }
  },
  errors: {
    UNAUTHORIZED: '登录已过期，请重新登录。',
    INVALID_GRANT: '登录已过期，请重新登录。',
    GOOGLE_REAUTH_REQUIRED: 'Google 日历的访问权限已失效，请重新连接 Google。',
    GOOGLE_NOT_CONFIGURED: '服务器尚未配置 Google 登录。',
    RATE_LIMITED: '操作过于频繁，请稍后再试。',
    STT_UNAVAILABLE: '服务器尚未启用语音识别。',
    TTS_UNAVAILABLE: '服务器尚未启用语音朗读。',
    INVALID_API_KEY: '密钥无效。请确认选择了正确的服务商，然后重新复制密钥。',
    GEMINI_KEY_REQUIRED: '此功能需要您自己的 Gemini API 密钥，请在设置中添加。',
    LLM_KEY_REQUIRED: '还没有此服务商的密钥，请在设置中添加。',
    UPSTREAM_ERROR: '外部服务出现故障，请稍后再试。',
    SERVICE_UNAVAILABLE: '服务器繁忙，请稍后再试。',
    PAYLOAD_TOO_LARGE: '内容太长。',
    UNSUPPORTED_MEDIA_TYPE: '不支持此音频格式。',
    VALIDATION_ERROR: '提交的数据无效。',
    NOT_FOUND: '找不到数据。',
    FORBIDDEN: '您没有权限执行此操作。',
    CONFLICT: '数据刚刚在别处被修改，请重试。',
    INTERNAL_ERROR: '服务器出错，请稍后再试。',
    BACKEND_UNREACHABLE: '无法连接服务器。请检查连接后重试。',
    TIMEOUT: '服务器响应超时，请重试。',
    SIGN_IN_TIMEOUT: '等待浏览器登录超时。',
    SIGN_IN_CANCELLED: '已取消登录。',
    DEV_LOGIN_UNAVAILABLE: '服务器尚未启用测试登录。',
    access_denied: '您拒绝了 Google 授权。',
    unverified_email: '此 Google 邮箱尚未验证。',
    account_conflict: '此邮箱已绑定另一个 Google 账号。',
    temporarily_unavailable: '登录服务暂时不可用。',
    server_error: '服务器出错，登录失败。'
  },
  model: {
    cloud: '云端',
    local: '本地',
    off: '未启用 AI',
    loading: '正在加载…',
    noRuntime: 'Ollama 未运行',
    usesCloud: (name: string): string => `正在使用云端模型 ${name}`,
    usesLocal: (name: string): string => `正在使用本机上的本地模型 ${name}`,
    usesNone: '助手只能理解内置的日程句式',
    change: '点击更换模型。',
    toCloud: (name: string): string => `已切换到云端：${name}。消息会发送给该模型的服务商。`,
    toLocal: (name: string): string => `已切换到本地：${name}。模型直接在本机运行。`,
    toNone: '已关闭 AI。助手只能理解内置的日程句式。',
    byCloud: (name: string): string => `由云端模型 ${name} 回答`,
    byLocal: (name: string): string => `由本机上的本地模型 ${name} 回答`
  },
  unknownError: '发生未知错误。',
  errorWithCode: (code) => `错误：${code}`,
  localLlmTest: '越南的首都是哪座城市？请用一句简短的话回答。',
  commandEmpty: '命令为空。',
  commandTooLong: (max) => `命令超过 ${max} 个字符。`,
  browser: {
    signedIn: '登录成功。您可以关闭此标签页并返回应用。',
    signInFailed: '登录失败。请返回 Voice Calendar Agent。'
  }
}
