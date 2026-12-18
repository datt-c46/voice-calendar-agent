import type { EventRepeat, ReminderUnit, TtsFallback, Weekday, WeekOfMonth } from '../backend'
import type { LocalModelId } from '../localModels'
import { durationText } from './duration'

const REMINDER_UNITS: Record<ReminderUnit, string> = {
  minutes: 'phút',
  hours: 'giờ',
  days: 'ngày',
  weeks: 'tuần'
}

const REPEAT_UNITS: Record<EventRepeat, string> = {
  daily: 'ngày',
  weekly: 'tuần',
  monthly: 'tháng',
  yearly: 'năm'
}

const WEEKDAYS: Record<Weekday, string> = {
  mon: 'Th 2',
  tue: 'Th 3',
  wed: 'Th 4',
  thu: 'Th 5',
  fri: 'Th 6',
  sat: 'Th 7',
  sun: 'CN'
}

const LONG_WEEKDAYS: Record<Weekday, string> = {
  mon: 'thứ Hai',
  tue: 'thứ Ba',
  wed: 'thứ Tư',
  thu: 'thứ Năm',
  fri: 'thứ Sáu',
  sat: 'thứ Bảy',
  sun: 'Chủ nhật'
}

const WEEKS_OF_MONTH: Record<WeekOfMonth, string> = {
  1: 'đầu tiên',
  2: 'tuần thứ hai',
  3: 'tuần thứ ba',
  4: 'tuần thứ tư',
  [-1]: 'cuối cùng'
}

/** Vietnamese texts; the other languages have the same shape (`Messages`). */
export const vi = {
  locale: 'vi-VN',
  /** Locale a system voice must have to read the replies. */
  voiceLocale: 'vi-VN',
  /** A date from its zero-padded parts. */
  date: (y: string, m: string, d: string): string => `${d}/${m}/${y}`,
  duration: (seconds: number): string =>
    durationText(seconds, {
      hour: (n) => `${n} giờ`,
      minute: (n) => `${n} phút`,
      second: (n) => `${n} giây`
    }),
  app: {
    name: 'Voice Calendar Agent',
    signInFailed: (reason: string): string => `Chưa thể đăng nhập: ${reason}`,
    signedInGoogle: (email: string): string =>
      `Đã đăng nhập ${email}. Các lệnh sẽ thao tác trực tiếp trên Google Calendar.`,
    signedInLocal: 'Đã đăng nhập. Bạn đang dùng lịch nội bộ.',
    signedOut: 'Đã đăng xuất.',
    signedOutEverywhere: 'Đã đăng xuất khỏi mọi thiết bị.',
    accountDeleted: 'Đã xóa tài khoản cùng toàn bộ dữ liệu.',
    signOutFailed: (reason: string): string => `Đăng xuất thất bại: ${reason}`,
    googleDisconnected: 'Đã ngắt kết nối Google. Bạn đang dùng lịch nội bộ.',
    googleDisconnectFailed: (reason: string): string => `Không ngắt được Google: ${reason}`,
    sendFailed: (reason: string): string => `Đã xảy ra lỗi khi gửi yêu cầu: ${reason}`,
    failed: (reason: string): string => `Đã xảy ra lỗi: ${reason}`,
    settings: 'Cài đặt',
    close: 'Đóng bảng'
  },
  header: {
    unreachable: 'Không kết nối được máy chủ',
    signingIn: 'Đang đăng nhập trên trình duyệt',
    connecting: 'Đang kết nối máy chủ',
    server: (url: string): string => `Máy chủ: ${url}`,
    tools: 'Công cụ',
    conversations: 'Danh sách cuộc trò chuyện',
    /** On the button of the list in a wide window; part of `conversations`, which screen readers say. */
    conversationsShort: 'Trò chuyện',
    help: 'Trợ giúp',
    settings: 'Cài đặt',
    toLight: 'Chuyển sang giao diện sáng',
    toDark: 'Chuyển sang giao diện tối',
    lightTheme: 'Giao diện sáng',
    darkTheme: 'Giao diện tối',
    light: 'Sáng',
    dark: 'Tối',
    cancel: 'Hủy',
    signInGoogle: 'Đăng nhập bằng Google',
    signInGoogleHint: 'Mở trình duyệt để đăng nhập bằng Google',
    signInDev: 'Đăng nhập thử',
    signInDevHint: 'Dùng tài khoản thử nghiệm đã cấu hình',
    signedIn: 'Đã đăng nhập',
    signOut: 'Đăng xuất',
    signOutHint: 'Đăng xuất khỏi tài khoản',
    googleCalendar: 'Lịch Google',
    localCalendar: 'Lịch nội bộ',
    reconnectGoogle: 'Kết nối lại Google',
    reconnectGoogleHint: 'Quyền Google đã mất, đăng nhập lại',
    disconnectGoogle: 'Ngắt Google',
    disconnectGoogleHint: 'Thu hồi quyền Google, chuyển sang lịch nội bộ',
    connectGoogle: 'Kết nối Google',
    connectGoogleHint: 'Đăng nhập bằng Google để dùng Google Calendar',
    timeZone: 'Múi giờ của lịch'
  },
  chat: {
    label: 'Hội thoại',
    emptyTitle: 'Bạn muốn lên lịch gì?',
    emptyText: 'Nói hoặc gõ một câu, chẳng hạn “Ngày mai tôi có lịch gì?”',
    /** With an online model, which can be asked anything. */
    llmTitle: 'Hôm nay bạn cần giúp gì?',
    llmText: 'Hỏi đáp, viết, dịch, tính toán, lên kế hoạch, hoặc nói việc cần lên lịch.',
    signedOutTitle: 'Bắt đầu với lịch của bạn',
    signedOutText: 'Đăng nhập để xem lịch, đặt cuộc hẹn hoặc tìm thời gian rảnh bằng giọng nói.',
    you: 'Bạn',
    assistant: 'Trợ lý',
    working: 'Trợ lý đang xử lý…',
    confirm: 'Xác nhận',
    cancel: 'Hủy',
    /** After the kind of an answer that waits for the user. */
    needsConfirm: 'Chờ bạn xác nhận',
    needsAnswer: 'Chờ bạn trả lời',
    copy: 'Sao chép',
    copyCode: 'Sao chép mã',
    copied: 'Đã sao chép',
    copyFailed: 'Không sao chép được'
  },
  choices: {
    pickOne: 'Chọn một lịch',
    pickSeveral: 'Chọn một hoặc nhiều lịch',
    pickTime: 'Chọn thời gian',
    pickValue: 'Chọn một câu trả lời',
    otherTime: 'Giờ khác',
    useTime: 'Chọn giờ này',
    selectAll: 'Chọn tất cả',
    clear: 'Bỏ chọn',
    remove: (n: number): string => (n > 0 ? `Xóa ${n} lịch đã chọn` : 'Đánh dấu lịch cần xóa'),
    pick: (n: number): string => (n > 0 ? `Chọn ${n} lịch đã chọn` : 'Đánh dấu lịch cần chọn'),
    /** Sent as the user's message; the server reads it back. */
    number: (numbers: string, label?: string): string =>
      `Số ${numbers}${label === undefined ? '' : `: ${label}`}`
  },
  event: {
    untitled: 'Sự kiện',
    allDay: 'Cả ngày',
    location: 'Địa điểm',
    notes: 'Ghi chú',
    openInGoogle: 'Mở trong Google Calendar',
    reminder: 'Thông báo',
    repeat: 'Lặp lại',
    tag: 'Tag',
    busy: 'Bận',
    free: 'Rảnh',
    now: 'Đang diễn ra',
    over: 'Đã qua',
    edit: 'Sửa chi tiết',
    editNamed: (title: string): string => `Sửa chi tiết lịch ${title}`,
    /** A notification: "30 phút trước". */
    before: (amount: number, unit: ReminderUnit): string =>
      `${amount} ${REMINDER_UNITS[unit]} trước`,
    atStart: 'Đúng giờ bắt đầu',
    noReminder: 'Không nhắc',
    /** Shown by the desktop when a notification is due: "Bắt đầu sau 30 phút". */
    startsIn: (amount: number, unit: ReminderUnit): string =>
      `Bắt đầu sau ${amount} ${REMINDER_UNITS[unit]}`,
    startsNow: 'Bắt đầu ngay bây giờ',
    /** "15:00, Thứ Năm 17/12"; `time` of an all-day event: "Cả ngày". */
    startsAt: (time: string, weekday: string, day: string, month: string): string =>
      `${time}, ${weekday} ${day}/${month}`,
    units: REMINDER_UNITS,
    repeats: {
      daily: 'Hàng ngày',
      weekly: 'Hàng tuần',
      monthly: 'Hàng tháng',
      yearly: 'Hàng năm',
      workdays: 'Các ngày trong tuần (T2 đến T6)',
      custom: 'Có lặp lại'
    },
    /** With more to it: "2 tuần một lần vào Th 2, Th 4, đến 30/06/2027". */
    repeatEvery: (interval: number, unit: EventRepeat): string =>
      `${interval} ${REPEAT_UNITS[unit]} một lần`,
    repeatOn: (repeat: string, days: string): string => `${repeat} vào ${days}`,
    repeatUntil: (repeat: string, date: string): string => `${repeat}, đến ${date}`,
    repeatTimes: (repeat: string, count: number): string => `${repeat}, ${count} lần`,
    weekdays: WEEKDAYS,
    longWeekdays: LONG_WEEKDAYS,
    /** "thứ Hai đầu tiên", "thứ Sáu cuối cùng" of a month. */
    weekdayOfMonth: (weekday: Weekday, week: WeekOfMonth): string =>
      `${LONG_WEEKDAYS[weekday]} ${WEEKS_OF_MONTH[week]}`,
    /** A notification by e-mail: "Email 1 ngày trước". */
    emailAt: (when: string): string => `Email ${when}`,
    visibilities: { public: 'Công khai', private: 'Riêng tư' },
    guests: 'Khách mời',
    moreGuests: (n: number): string => `và ${n} người nữa`,
    /** What a guest has answered to the invitation. */
    answers: { yes: 'Đồng ý', no: 'Từ chối', maybe: 'Có thể', none: 'Chưa trả lời' },
    /** What the user has answered to it. */
    myAnswers: {
      yes: 'Bạn sẽ tham gia',
      no: 'Bạn không tham gia',
      maybe: 'Bạn có thể tham gia',
      none: 'Bạn chưa trả lời lời mời'
    },
    joinMeet: 'Vào Google Meet',
    /** A video call of another service. */
    joinCall: 'Vào cuộc gọi video',
    colors: {
      tomato: 'Đỏ',
      flamingo: 'Hồng',
      tangerine: 'Cam',
      banana: 'Vàng',
      sage: 'Xanh lá nhạt',
      basil: 'Xanh lá',
      peacock: 'Xanh da trời',
      blueberry: 'Xanh dương',
      lavender: 'Tím nhạt',
      grape: 'Tím',
      graphite: 'Xám'
    }
  },
  editor: {
    title: 'Chi tiết lịch',
    name: 'Tiêu đề',
    nameRequired: 'Hãy nhập tiêu đề của lịch.',
    times: {
      start: 'Bắt đầu',
      startDate: 'Ngày bắt đầu',
      startTime: 'Giờ bắt đầu',
      end: 'Kết thúc',
      endDate: 'Ngày kết thúc',
      endTime: 'Giờ kết thúc',
      missing: 'Hãy nhập đủ ngày và giờ.',
      order: 'Lịch phải kết thúc sau khi bắt đầu.',
      /** For several occurrences of some repetitions. */
      day: 'Với cách lặp này, nhiều lần cùng lúc chỉ đổi được giờ, không đổi được ngày.'
    },
    place: 'Địa điểm',
    placeHint: 'Thêm địa điểm',
    reminders: 'Thông báo',
    reminderModes: {
      default: 'Theo mặc định của lịch',
      custom: 'Tự chọn',
      none: 'Không nhắc'
    },
    reminderAmount: (n: number): string => `Thông báo ${n}: trước bao lâu`,
    reminderUnit: (n: number): string => `Thông báo ${n}: đơn vị`,
    beforeStart: 'trước khi bắt đầu',
    reminderWay: (n: number): string => `Thông báo ${n}: cách báo`,
    reminderWays: { popup: 'Thông báo', email: 'Email' },
    addReminder: 'Thêm thông báo',
    removeReminder: (n: number): string => `Bỏ thông báo ${n}`,
    reminderRange: 'Mỗi thông báo sớm nhất là 4 tuần trước khi bắt đầu.',
    repeat: 'Lặp lại',
    repeatNone: 'Không lặp lại',
    repeatCustom: 'Theo quy tắc riêng',
    repeatCustomHint: 'Lịch này lặp theo quy tắc riêng. Hãy đổi cách lặp trong Google Calendar.',
    /** A repetition of the user's own. */
    rule: {
      own: 'Tùy chỉnh…',
      every: 'Lặp lại mỗi',
      unit: 'Ngày, tuần, tháng hay năm',
      /** Of one and of several: "1 tuần", "2 tuần". */
      units: { one: REPEAT_UNITS, many: REPEAT_UNITS },
      days: 'Vào các ngày',
      inMonth: 'Ngày trong tháng',
      onDate: (day: number): string => `Vào ngày ${day}`,
      onWeekday: (weekday: string): string => `Vào ${weekday}`,
      end: 'Kết thúc lặp',
      ends: { never: 'Không bao giờ', until: 'Đến ngày', count: 'Sau số lần' },
      until: 'Ngày lặp cuối cùng',
      count: 'Số lần',
      times: 'lần',
      /** When the event does not start on one of the chosen days. */
      first: (day: string): string => `Lần đầu là ${day}.`,
      range: (max: number): string => `Hãy nhập một số từ 1 đến ${max}.`,
      untilRange: 'Hãy chọn một ngày không sớm hơn ngày bắt đầu.'
    },
    /** Which occurrences of a repeating event the form changes. */
    scopes: {
      label: 'Áp dụng cho',
      occurrence: 'Chỉ lần này',
      following: 'Lần này và các lần sau',
      series: 'Tất cả các lần',
      /** Why this one alone cannot be chosen once the repeat is another one. */
      fixed: 'Không thể đổi cách lặp cho riêng một lần.',
      /** For the repeating event itself, which has no choice. */
      whole: 'Thay đổi áp dụng cho tất cả các lần của lịch này.'
    },
    tag: 'Tag màu',
    tagDefault: 'Màu của lịch',
    showAs: 'Trạng thái',
    visibility: 'Chế độ hiển thị',
    visibilityDefault: 'Theo mặc định của lịch',
    meet: {
      label: 'Cuộc gọi video',
      add: 'Thêm Google Meet',
      pending: 'Link sẽ được tạo khi bạn lưu.',
      remove: 'Bỏ cuộc gọi video'
    },
    guests: {
      label: 'Khách mời',
      hint: 'Nhập email rồi nhấn Enter',
      remove: (name: string): string => `Bỏ khách mời ${name}`,
      organizer: 'Người tổ chức',
      count: (n: number): string => `${n} khách mời`,
      notify: 'Gửi email báo cho khách mời',
      invalid: 'Email chưa đúng. Ví dụ: ten@example.com',
      tooMany: (max: number): string => `Mỗi lần mời được tối đa ${max} người.`
    },
    /** The user's own answer to an invitation. */
    answer: 'Bạn có tham gia không?',
    answers: { yes: 'Có', no: 'Không', maybe: 'Có thể' },
    description: 'Mô tả',
    descriptionHint: 'Thêm mô tả',
    save: 'Lưu thay đổi',
    saving: 'Đang lưu…',
    cancel: 'Hủy',
    failed: (reason: string): string => `Chưa lưu được: ${reason}`
  },
  agenda: {
    title: 'Lịch của bạn',
    /** What has not ended, by when it starts; a week begins on Monday. */
    groups: { thisWeek: 'Tuần này', thisMonth: 'Tháng này', later: 'Sau này' },
    recent: 'Vừa qua',
    loading: 'Đang tải lịch…',
    empty: 'Chưa có lịch nào sắp tới.',
    failed: 'Chưa tải được lịch.',
    retry: 'Thử lại',
    today: 'Hôm nay',
    tomorrow: 'Ngày mai',
    yesterday: 'Hôm qua',
    open: (title: string): string => `Xem và sửa chi tiết lịch ${title}`,
    count: (n: number): string => (n > 0 ? `${n} lịch sắp tới` : 'Chưa có lịch sắp tới')
  },
  intents: {
    LIST_EVENTS: 'Xem lịch',
    CREATE_EVENT: 'Tạo lịch',
    UPDATE_EVENT: 'Sửa lịch',
    DELETE_EVENT: 'Xóa lịch',
    CHECK_AVAILABILITY: 'Kiểm tra lịch trống',
    SHOW_EVENT: 'Xem lịch',
    CONFIRM_ACTION: 'Đã xác nhận',
    REJECT_ACTION: 'Đã hủy',
    CHAT: 'Trò chuyện',
    UNKNOWN: 'Chưa rõ yêu cầu',
    ERROR: 'Lỗi'
  },
  input: {
    label: 'Câu lệnh',
    placeholder: 'Hỏi về lịch hoặc nhập việc cần lên lịch…',
    llmPlaceholder: 'Hỏi bất cứ điều gì, hoặc nhập lịch mới…',
    signedOutPlaceholder: 'Hãy đăng nhập để bắt đầu…',
    send: 'Gửi',
    sending: 'Đang gửi…',
    /** After "Enter" and after "Shift + Enter". */
    enterHint: 'để gửi',
    newLineHint: 'xuống dòng'
  },
  samples: {
    title: 'Câu lệnh mẫu',
    fill: (text: string): string => `Điền câu lệnh: ${text}`,
    items: [
      'Ngày mai tôi có lịch gì?',
      'Đặt lịch họp nhóm lúc 9 giờ sáng mai',
      'Chiều thứ sáu tôi rảnh lúc nào?',
      'Dời cuộc họp nhóm sáng mai sang 10 giờ'
    ],
    llmItems: [
      'Ngày mai tôi có lịch gì?',
      'Lên lịch ôn TOEIC 2 tuần tới, mỗi tối 1 tiếng',
      'Viết email xin nghỉ phép thứ sáu này',
      'Dịch sang tiếng Anh: Hẹn gặp bạn vào tuần sau',
      'Đặt lịch họp nhóm lúc 9 giờ sáng mai'
    ]
  },
  mic: {
    start: 'Bắt đầu nghe',
    stop: 'Dừng nghe',
    opening: 'Đang mở…',
    signInFirst: 'Hãy đăng nhập trước',
    denied: 'Chưa có quyền dùng micro. Hãy cho phép ứng dụng dùng micro trong cài đặt thiết bị.',
    missing: 'Không tìm thấy micro. Hãy kết nối micro rồi thử lại.',
    busy: 'Ứng dụng khác đang dùng micro.',
    failed: 'Không thể khởi động micro.',
    unsupported: 'Thiết bị này không hỗ trợ thu âm.'
  },
  wake: {
    call: (phrase: string): string => `Gọi “${phrase}”`,
    micStaysOn: 'Micro luôn bật khi chờ gọi',
    localOnly: 'Chỉ nghe trên máy này cho tới khi bạn gọi',
    notInstalled: 'Chưa cài mô hình nghe trên máy (pnpm stt:model)'
  },
  voice: {
    title: 'Giọng nói',
    status: 'Trạng thái giọng nói',
    level: 'Mức âm thanh',
    states: {
      idle: ['Micro sẵn sàng', 'Bấm hình micro để ra lệnh bằng giọng nói'],
      initializing: ['Đang khởi động…', 'Đang chuẩn bị bộ nhận biết giọng nói'],
      listening: ['Đang nghe', 'Chưa phát hiện giọng nói'],
      speaking: ['Đang thu giọng nói', 'Phát hiện giọng nói'],
      'speech-ended': ['Đã thu xong', 'Sẵn sàng cho lệnh tiếp theo'],
      transcribing: ['Đang nhận dạng…', 'Chuyển giọng nói thành văn bản'],
      processing: ['Đang xử lý…', 'Đang thực hiện thao tác lịch'],
      'speaking-assistant': ['Trợ lý đang đọc', 'Micro tạm dừng để tránh thu lại tiếng loa'],
      success: ['Hoàn tất', 'Đã thực hiện thao tác lịch'],
      error: ['Lỗi giọng nói', 'Không thể hoàn tất thao tác'],
      signedOut: ['Chưa đăng nhập', 'Đăng nhập để ra lệnh bằng giọng nói']
    },
    asleep: (phrase: string): [string, string] => ['Đang chờ gọi', `Nói “${phrase}” để ra lệnh`],
    awake: (idle: string): [string, string] => [
      'Đang nghe',
      `Im lặng ${idle} thì quay lại chờ gọi`
    ],
    nothingHeard: 'Không nhận diện được nội dung.',
    requestFailed: 'Không thể xử lý yêu cầu.',
    recognitionFailed: 'Không thể nhận diện giọng nói.',
    startFailed: 'Không thể khởi động bộ nhận biết giọng nói.',
    recognizing: 'Đang nhận dạng giọng nói…',
    executing: 'Đang xử lý lệnh…',
    details: 'Chi tiết',
    hideDetails: 'Ẩn chi tiết',
    clear: 'Xóa',
    clearHint: 'Xóa nội dung lệnh giọng nói',
    reading: 'Đang đọc',
    stopReading: 'Dừng đọc',
    stopReadingHint: 'Dừng đọc phản hồi',
    replay: 'Nghe lại',
    replayHint: 'Nghe lại phản hồi',
    latency: 'Độ trễ từng bước',
    steps: {
      stt: 'Nhận dạng',
      agent: 'Trợ lý',
      firstSentence: 'Câu đầu',
      firstAudio: 'Âm phản hồi',
      tts: 'Đọc',
      total: 'Tổng'
    },
    serverVoice: 'Giọng mặc định của máy chủ',
    noVoice: 'Không tìm thấy giọng đọc nào trên hệ thống.',
    otherVoice: (voice: string): string =>
      `Hệ thống chưa có giọng tiếng Việt (vi-VN). Đang dùng giọng mặc định: ${voice}.`,
    /** "15:00 đến 16:00" */
    to: 'đến',
    /**
     * For the server's voice, which reads "micro" like the English name Michael. "AI" is said as people here say it, so
     * that it does not sound like the word "ai" (who); only in capitals, as the word itself is written in small letters.
     */
    spelled: (text: string): string =>
      text.replace(/\bmicro\b/gi, 'mi crô').replace(/\bAI\b/g, 'ây ai')
  },
  conversations: {
    title: 'Cuộc trò chuyện',
    start: 'Cuộc trò chuyện mới',
    /** When they were last used. */
    periods: { today: 'Hôm nay', yesterday: 'Hôm qua', week: '7 ngày qua', older: 'Cũ hơn' },
    untitled: 'Cuộc trò chuyện chưa có tên',
    loading: 'Đang tải cuộc trò chuyện…',
    none: 'Chưa có cuộc trò chuyện nào.',
    failed: 'Không thể tải cuộc trò chuyện.',
    more: 'Tải thêm cuộc trò chuyện',
    retry: 'Thử lại',
    loadingMessages: 'Đang tải tin nhắn…',
    messagesFailed: 'Không thể tải các tin nhắn trước đó.',
    gone: 'Cuộc trò chuyện này không còn nữa.',
    remove: (title: string): string => `Xóa cuộc trò chuyện “${title}”`,
    removeTitle: 'Xóa cuộc trò chuyện này?',
    removeText: 'Bạn sẽ không thể khôi phục các tin nhắn. Lịch của bạn không bị ảnh hưởng.',
    removeConfirm: 'Xóa',
    cancel: 'Hủy'
  },
  /** The tour for new users. The texts of the steps are also read aloud. */
  tour: {
    label: 'Hướng dẫn sử dụng',
    start: 'Bắt đầu',
    later: 'Để sau',
    next: 'Tiếp tục',
    finish: 'Hoàn tất',
    skipStep: 'Bỏ qua bước này',
    close: 'Thoát hướng dẫn',
    mute: 'Tắt giọng hướng dẫn',
    unmute: 'Bật giọng hướng dẫn',
    fill: 'Điền câu mẫu',
    steps: {
      signIn: {
        title: 'Đăng nhập trước đã',
        text: 'Hãy bấm vào nút đang sáng để đăng nhập. Sau đó phần hướng dẫn sẽ tiếp tục.',
        waiting: 'Hãy đăng nhập trong trình duyệt vừa mở, rồi quay lại đây.'
      },
      welcome: {
        title: 'Chào mừng bạn!',
        text: 'Đây là trợ lý lịch của bạn. Bạn nói hoặc gõ, trợ lý sẽ đặt lịch, sửa lịch và xem lịch giúp bạn. Hãy làm theo chỗ đang sáng trên màn hình, chỉ mất khoảng một phút.'
      },
      model: {
        title: 'Chọn AI cho trợ lý',
        text: 'Trước hết, hãy chọn AI cho trợ lý. Bấm vào Cài đặt đang sáng.',
        /** `name`: the online service, e.g. Gemini. */
        cloud: (name: string): string =>
          `Trợ lý đang dùng ${name}, một AI trên mạng. Bạn có thể đổi trong Cài đặt, mục AI.`,
        /** `name`: the SLM on this computer. */
        local: (name: string): string =>
          `Trợ lý đang dùng ${name}, một AI chạy ngay trên máy này. Bạn có thể đổi trong Cài đặt, mục AI.`,
        /** `name`: the SLM chosen on this computer, which cannot answer while Ollama is not running. */
        noRuntime: (name: string): string =>
          `Trợ lý đã chọn ${name}, nhưng Ollama trên máy chưa chạy nên AI này chưa trả lời được. Bấm vào Cài đặt đang sáng, mục AI, để mở Ollama hoặc chọn Cloud.`
      },
      sample: {
        title: 'Nhờ bằng một câu',
        text: 'Bạn cứ nhờ trợ lý bằng một câu bình thường. Hãy bấm thử vào câu mẫu đang sáng.'
      },
      write: {
        title: 'Nhờ bằng một câu',
        text: 'Hãy gõ điều bạn cần vào ô này, hoặc dùng câu mẫu, rồi bấm Gửi.'
      },
      send: {
        title: 'Gửi cho trợ lý',
        text: 'Câu của bạn đã có sẵn. Giờ hãy bấm nút Gửi.',
        waiting: 'Trợ lý đang trả lời…'
      },
      answer: {
        title: 'Câu trả lời ở đây',
        text: 'Trợ lý trả lời trong khung chat. Bạn có thể bật hoặc tắt giọng đọc câu trả lời trong Cài đặt, mục Âm thanh.'
      },
      mic: {
        title: 'Nói thay vì gõ',
        text: 'Giờ hãy thử bằng giọng nói. Hãy bấm vào micro đang sáng.',
        opening: 'Đang mở micro…',
        say: 'Trợ lý đang nghe. Hãy nói:',
        working: 'Trợ lý đang xử lý câu bạn vừa nói…',
        failed: (reason: string): string =>
          `${reason} Bạn có thể bấm micro để thử lại, hoặc bỏ qua bước này.`
      },
      micOff: {
        title: 'Tắt micro',
        text: 'Trợ lý đã nghe được và trả lời trong khung chat. Nói xong, hãy bấm vào bốn dấu chấm để tắt micro.'
      },
      wake: {
        title: 'Gọi mà không cần bấm',
        text: (phrase: string): string =>
          `Đánh dấu vào ô này thì bạn chỉ cần gọi “${phrase}” là trợ lý bắt đầu nghe.`,
        on: (phrase: string): string =>
          `Đã bật. Khi app đang mở, bạn cứ gọi “${phrase}” rồi nói điều mình cần.`
      },
      agenda: {
        title: 'Lịch của bạn',
        text: 'Lịch của bạn nằm ở đây, chia theo tuần này, tháng này và sau này. Lịch vừa qua nằm ở cuối. Bấm vào một lịch để xem hoặc sửa.'
      },
      conversations: {
        title: 'Các cuộc trò chuyện',
        text: 'Khi cần, hãy bấm nút này để xem các cuộc trò chuyện trước. Bạn có thể mở lại một cuộc và nói tiếp.'
      },
      settings: {
        title: 'Cài đặt',
        text: 'Màu sắc, hình nền, giọng đọc và micro đều đổi được trong Cài đặt. Muốn xem lại hướng dẫn này, hãy vào mục Chung. Chúc bạn dùng vui!'
      }
    }
  },
  help: {
    title: 'Trợ giúp',
    about:
      'Chọn 1 hướng dẫn: app tô sáng chỗ cần bấm và dẫn bạn làm từng bước, ngay trên lịch thật của bạn. Bấm Esc để thoát lúc nào cũng được.',
    sections: {
      start: 'Bắt đầu',
      calendar: 'Đặt và xem lịch',
      voice: 'Giọng nói',
      chats: 'Trò chuyện',
      settings: 'Cài đặt',
      advanced: 'Nâng cao'
    },
    practice: {
      send: 'Câu đã có trong ô. Hãy bấm Gửi hoặc nhấn Enter.',
      waiting: 'Trợ lý đang trả lời…',
      choose: 'Trợ lý hỏi bạn chọn 1 mục. Bấm vào mục đúng trong câu trả lời.',
      confirmTitle: 'Xác nhận',
      confirm: 'Trợ lý đọc lại và chờ bạn đồng ý rồi mới ghi. Bấm Xác nhận, hoặc nói “có”.',
      failed: 'Lần này trợ lý chưa làm được. Bạn thử lại, hoặc bấm “Bỏ qua bước này”.',
      more: 'Trợ lý cần thêm 1 thông tin. Hãy trả lời câu hỏi của trợ lý.'
    },
    guides: {
      tour: {
        name: 'Hướng dẫn cho người mới',
        about: 'Đi 1 vòng qua các phần chính của app, khoảng 1 phút.'
      },
      model: {
        name: 'Chọn AI cho trợ lý',
        about: 'Cloud bằng API key miễn phí, hoặc Local chạy ngay trên máy.'
      },
      create: {
        name: 'Đặt lịch bằng 1 câu',
        about: 'Một câu có đủ việc, giờ, nơi, nhắc trước và màu.',
        steps: {
          say: {
            title: 'Nói đủ ý trong 1 câu',
            text: 'Bạn nói hoặc gõ 1 câu như nói với người thật: việc gì, lúc nào, ở đâu, nhắc trước bao lâu, màu gì. Hãy thử câu mẫu.',
            example:
              'Thêm lịch họp nhóm đồ án lúc 3 giờ chiều mai ở thư viện, nhắc trước 30 phút, màu đỏ'
          },
          answer: {
            title: 'Trợ lý tách từng phần',
            text: 'Trợ lý tách đúng tên, giờ, nơi, nhắc trước và màu, rồi ghi vào lịch. Nếu bạn nói bằng giọng, trợ lý đọc lại và chờ bạn nói “có” rồi mới ghi.'
          },
          agenda: {
            title: 'Lịch mới ở đây',
            text: 'Lịch vừa đặt hiện ở cột Lịch của bạn. Đây là lịch thật: không cần nữa thì nói “Giúp tôi xóa lịch họp nhóm đồ án”.'
          }
        }
      },
      missingTime: {
        name: 'Khi chưa nói giờ',
        about: 'Trợ lý không tự đoán mà hỏi lại, kèm các giờ còn trống.',
        steps: {
          say: {
            title: 'Đặt lịch chưa có giờ',
            text: 'Thử đặt 1 lịch mà chưa nói giờ.',
            example: 'Đặt lịch gặp giảng viên hướng dẫn vào ngày mốt'
          },
          choose: {
            title: 'Chọn 1 giờ',
            text: 'Trợ lý hỏi mấy giờ và đưa các giờ còn trống. Hãy bấm 1 giờ. Lần sau bạn cũng có thể nói hoặc gõ giờ, ví dụ “9 giờ sáng”.'
          },
          answer: {
            title: 'Đã đặt',
            text: 'Lịch đã được đặt vào giờ bạn chọn. Trợ lý hiểu giờ theo việc: “7 giờ” của bữa tối là 7 giờ tối.'
          }
        }
      },
      ask: {
        name: 'Xem lịch và giờ rảnh',
        about: 'Hỏi ngày mai có gì, giờ nào còn trống.',
        steps: {
          day: {
            title: 'Hỏi lịch của 1 ngày',
            text: 'Hỏi trợ lý như hỏi thư ký.',
            example: 'Ngày mai tôi có lịch gì?'
          },
          dayAnswer: {
            title: 'Danh sách lịch',
            text: 'Trợ lý kể các lịch của ngày đó theo giờ. Bạn cũng hỏi được “Ngày mai lịch đầu tiên là gì?”.'
          },
          free: {
            title: 'Hỏi giờ rảnh',
            text: 'Bây giờ hỏi xem 1 giờ cụ thể có rảnh không.',
            example: '3 giờ chiều mai tôi có rảnh không?'
          },
          freeAnswer: {
            title: 'Rảnh hay bận',
            text: 'Trợ lý nói bạn rảnh, hoặc bận vì lịch nào. Hỏi cả buổi cũng được: “Sáng mốt tôi có rảnh không?”.'
          }
        }
      },
      change: {
        name: 'Dời, đổi ý và xóa lịch',
        about: 'Nói tắt về lịch vừa đặt, trợ lý hỏi lại trước khi đổi.',
        steps: {
          create: {
            title: 'Đặt 1 lịch để thử',
            text: 'Trước hết, đặt 1 lịch để thử dời và xóa.',
            example: 'Đặt lịch cà phê với Nam lúc 8 giờ sáng ngày mốt'
          },
          move: {
            title: 'Dời bằng câu nói tắt',
            text: 'Không cần nhắc tên lịch: trợ lý nhớ bạn đang nói về lịch nào.',
            example: 'thôi để 10 giờ đi'
          },
          confirmMove: {
            title: 'Xác nhận',
            text: 'Trợ lý đọc lại thay đổi và chờ bạn đồng ý. Hãy bấm Xác nhận, hoặc nói “có”. Đang dùng micro thì có thể nói luôn giờ khác, ví dụ “không phải, 11 giờ cơ”.'
          },
          remove: {
            title: 'Đổi ý, không đặt nữa',
            text: 'Giờ thử bỏ lịch này.',
            example: 'thôi không đặt nữa'
          },
          confirmRemove: {
            title: 'Xóa an toàn',
            text: 'Trợ lý luôn hỏi lại trước khi xóa. Bấm Xác nhận để xóa, hoặc Hủy để giữ.'
          },
          done: {
            title: 'Xong',
            text: 'Lịch của bạn trở lại như cũ. Có nhiều lịch trùng tên thì trợ lý hỏi bạn muốn đổi hay xóa lịch nào.'
          }
        }
      },
      details: {
        name: 'Xem và sửa chi tiết lịch',
        about: 'Sửa tên, giờ, nơi, ghi chú, màu, nhắc trước bằng tay.',
        steps: {
          open: {
            title: 'Bấm vào 1 lịch',
            text: 'Bấm vào 1 lịch trong cột Lịch của bạn. Khung chi tiết sẽ mở ra: sửa tên, giờ, nơi, ghi chú, màu, nhắc trước, lặp lại, khách mời, rồi bấm Lưu thay đổi. Chưa có lịch nào thì hãy làm bài “Đặt lịch bằng 1 câu” trước.'
          }
        }
      },
      speak: {
        name: 'Ra lệnh bằng giọng nói',
        about: 'Bấm micro, nói, rồi tắt micro.'
      },
      wake: {
        name: 'Gọi trợ lý không cần bấm',
        about: 'Bật câu gọi, rồi chỉ cần gọi là trợ lý nghe.'
      },
      reader: {
        name: 'Chọn giọng đọc',
        about: 'Piper có sẵn, hoặc giọng Gemini bằng key của bạn; tốc độ, loa.',
        steps: {
          open: {
            title: 'Mở Cài đặt, mục Âm thanh',
            text: 'Bấm Cài đặt đang sáng. App mở mục Âm thanh: chọn Bộ đọc Piper hoặc Gemini, chọn giọng, tốc độ, loa, rồi bấm Nghe thử.'
          }
        }
      },
      microphone: {
        name: 'Chọn và thử micro',
        about: 'Chọn micro, lọc ồn, thử xem app có nghe rõ không.',
        steps: {
          open: {
            title: 'Mở Cài đặt, mục Micro',
            text: 'Bấm Cài đặt đang sáng. App mở mục Micro: chọn micro, rồi bấm Kiểm tra micro và nói vài câu để xem thanh âm lượng.'
          }
        }
      },
      conversations: {
        name: 'Mở lại cuộc trò chuyện cũ',
        about: 'Xem các cuộc trò chuyện trước và nói tiếp.',
        steps: {
          open: {
            title: 'Bấm Trò chuyện',
            text: 'Bấm nút đang sáng. Bảng hiện các cuộc trò chuyện trước, mỗi cuộc có tên và ngày. Bấm 1 cuộc để mở lại và nói tiếp, hoặc bấm Cuộc trò chuyện mới.'
          }
        }
      },
      google: {
        name: 'Kết nối Google Calendar',
        about: 'Để trợ lý đọc và ghi vào lịch Google của bạn.',
        steps: {
          open: {
            title: 'Mở Cài đặt, mục Lịch',
            text: 'Bấm Cài đặt đang sáng. App mở mục Lịch: bấm Kết nối Google và đồng ý trong trình duyệt. Ở đây bạn cũng chọn múi giờ và thời lượng mặc định của lịch.'
          }
        }
      },
      language: {
        name: 'Đổi ngôn ngữ',
        about: 'Tiếng Việt, tiếng Anh hoặc tiếng Trung.',
        steps: {
          open: {
            title: 'Mở Cài đặt, mục Chung',
            text: 'Bấm Cài đặt đang sáng. App mở mục Chung: chọn ngôn ngữ. Giao diện, câu gọi, câu trả lời và giọng đọc đổi theo.'
          }
        }
      },
      appearance: {
        name: 'Đổi giao diện',
        about: 'Sáng, tối, màu chủ đề, hình nền, cỡ chữ.',
        steps: {
          open: {
            title: 'Mở Cài đặt, mục Giao diện',
            text: 'Bấm Cài đặt đang sáng. App mở mục Giao diện: chọn sáng hoặc tối, màu chủ đề, hình nền, độ trong và cỡ chữ.'
          }
        }
      },
      feedback: {
        name: 'Góp ý và báo lỗi',
        about: 'Gửi góp ý hay báo lỗi cho nhóm phát triển.',
        steps: {
          open: {
            title: 'Mở Cài đặt, mục Góp ý',
            text: 'Bấm Cài đặt đang sáng. App mở mục Góp ý & báo lỗi: viết điều bạn muốn nói rồi bấm Gửi.'
          }
        }
      },
      many: {
        name: 'Một câu, nhiều lịch',
        about: 'Hai giờ trong 1 câu thành 2 lịch, rồi sửa cả hai cùng lúc.',
        steps: {
          say: {
            title: 'Hai giờ trong 1 câu',
            text: 'Nói 2 giờ trong cùng 1 câu.',
            example:
              'Thêm lịch nộp hồ sơ bảo hiểm vào ngày mai, lúc 10 giờ sáng và 3 giờ chiều, có thông báo luôn'
          },
          answer: {
            title: 'Hai lịch',
            text: 'Trợ lý tạo 2 lịch, mỗi giờ 1 lịch.'
          },
          both: {
            title: 'Sửa cả hai',
            text: 'Giờ nói “cả hai”: trợ lý hiểu là 2 lịch vừa tạo.',
            example: 'cả hai nhắc trước 15 phút nhé'
          },
          bothAnswer: {
            title: 'Đã sửa cả hai',
            text: 'Cả 2 lịch đều nhắc trước 15 phút. Không cần nữa thì nói “Giúp tôi xóa lịch nộp hồ sơ bảo hiểm” rồi chọn cả hai.'
          }
        }
      },
      repeat: {
        name: 'Lịch lặp lại',
        about: 'Lịch hàng tuần, giới hạn số lần, đổi 1 buổi hay tất cả.',
        steps: {
          say: {
            title: 'Lịch hàng tuần',
            text: 'Nói các thứ trong tuần và giờ.',
            example: 'Đặt lịch học tiếng Anh thứ 2, 4, 6 hàng tuần lúc 7 giờ tối'
          },
          limit: {
            title: 'Giới hạn số lần',
            text: 'Giờ cho lịch chỉ lặp 10 lần.',
            example: 'cho lịch học tiếng Anh lặp 10 lần thôi'
          },
          confirm: {
            title: 'Xác nhận',
            text: 'Bấm Xác nhận, hoặc nói “có”.'
          },
          done: {
            title: 'Đổi 1 buổi hay tất cả',
            text: 'Khi bạn đổi hay xóa 1 lịch lặp, trợ lý hỏi đổi buổi này hay tất cả các buổi. Không cần nữa thì nói “Giúp tôi xóa lịch học tiếng Anh”.'
          }
        }
      },
      complete: {
        name: 'Tạo 1 lịch đầy đủ qua nhiều lượt',
        about:
          'Đặt lịch trước, rồi nói thêm nơi, màu, nhắc trước, ghi chú; trợ lý ghép tất cả vào 1 lịch.',
        steps: {
          create: {
            title: 'Bắt đầu bằng việc và giờ',
            text: 'Không cần nói hết 1 lần. Bắt đầu bằng việc, giờ và 1 ghi chú.',
            example:
              'Đặt lịch gọi điện với khách hàng lúc 11 giờ sáng mai, ghi chú chuẩn bị báo giá'
          },
          place: {
            title: 'Thêm nơi và màu',
            text: 'Giờ nói thêm nơi và màu cho đúng lịch đó.',
            example: 'đổi địa điểm gọi điện với khách hàng thành phòng họp A và gắn màu xanh lá'
          },
          confirmPlace: {
            title: 'Xác nhận',
            text: 'Trợ lý đọc lại các thay đổi. Bấm Xác nhận, hoặc nói “có”.'
          },
          remind: {
            title: 'Thêm nhắc trước',
            text: 'Bây giờ thêm thông báo trước giờ gọi.',
            example: 'nhắc trước 15 phút cho lịch gọi điện với khách hàng'
          },
          confirmRemind: {
            title: 'Xác nhận',
            text: 'Bấm Xác nhận, hoặc nói “có”.'
          },
          note: {
            title: 'Thêm ghi chú bằng câu tự nhiên',
            text: 'Nói dài, nói vòng cũng được: trợ lý tìm đúng lịch và thêm vào sau ghi chú cũ, không đè lên.',
            example:
              'Cái lịch gọi điện với khách hàng ngày mai á bạn thêm vào mô tả giúp tôi là tôi cần phải mang theo điện thoại nữa'
          },
          confirmNote: {
            title: 'Xác nhận',
            text: 'Bấm Xác nhận, hoặc nói “có”.'
          },
          look: {
            title: 'Một lịch đầy đủ',
            text: 'Lịch này giờ đã có đủ giờ, nơi, màu, nhắc trước và 2 ghi chú. Bấm vào nó ở cột Lịch của bạn để xem. Với Google Calendar còn thêm được khách mời và Google Meet, ví dụ “mời thêm lan@example.com vào lịch gọi điện với khách hàng”.'
          }
        }
      }
    }
  },
  settings: {
    loading: 'Đang tải cài đặt…',
    loadFailed: 'Không tải được cài đặt của tài khoản. Các cài đặt của máy này vẫn dùng được.',
    reload: 'Tải lại',
    saving: 'Đang lưu…',
    saved: 'Đã lưu.',
    cancel: 'Hủy',
    working: 'Đang thực hiện…',
    tabList: 'Các nhóm cài đặt',
    tabs: {
      general: 'Chung',
      appearance: 'Giao diện',
      speech: 'Âm thanh',
      microphone: 'Micro',
      ai: 'AI',
      calendar: 'Lịch',
      account: 'Tài khoản',
      feedback: 'Góp ý & báo lỗi',
      about: 'Giới thiệu'
    },
    systemDevice: 'Mặc định của hệ thống',
    device: (n: number): string => `Thiết bị ${n}`,
    deviceMissing: 'Thiết bị đã chọn',
    deviceMissingHint: 'Thiết bị đã chọn không còn kết nối, nên app dùng thiết bị mặc định.',
    general: {
      language: 'Ngôn ngữ',
      languageHint: 'Trợ lý chỉ nghe, trả lời và đọc bằng ngôn ngữ này. Giao diện cũng đổi theo.',
      window: 'Cửa sổ',
      alwaysOnTop: 'Luôn nằm trên các cửa sổ khác',
      alwaysOnTopHint: 'Cửa sổ trợ lý không bị ứng dụng khác che.',
      help: 'Trợ giúp',
      tour: 'Hướng dẫn sử dụng',
      tourHint: 'Xem lại phần chỉ dẫn từng bước, như lần đầu mở app.',
      tourRun: 'Xem hướng dẫn'
    },
    appearance: {
      sample: {
        question: 'Mai mình có lịch gì?',
        answer: 'Ngày mai bạn họp nhóm lúc 9 giờ.',
        button: 'Xem chi tiết'
      },
      colours: 'Màu sắc',
      theme: 'Chế độ',
      themes: { system: 'Theo hệ thống', light: 'Sáng', dark: 'Tối' },
      palette: 'Màu chủ đề',
      palettes: {
        jade: 'Ngọc',
        leaf: 'Lá',
        ocean: 'Biển',
        indigo: 'Chàm',
        lavender: 'Oải hương',
        rose: 'Hồng',
        honey: 'Mật ong',
        stone: 'Đá',
        picture: 'Theo hình nền',
        own: 'Tự chọn'
      },
      hue: 'Sắc màu',
      backdrop: 'Hình nền',
      picture: 'Chọn hình',
      backdrops: {
        none: 'Không có',
        silk: 'Dải lụa',
        hills: 'Đồi núi',
        sea: 'Biển chiều',
        sky: 'Bầu trời',
        leaves: 'Vườn lá',
        aurora: 'Cực quang',
        own: 'Ảnh của bạn'
      },
      pick: 'Chọn ảnh từ máy…',
      pickAnother: 'Đổi ảnh khác…',
      removePicture: 'Xóa ảnh',
      pictureHint: 'Ảnh của bạn chỉ nằm trên máy này.',
      pictureSet: 'Đã đặt ảnh làm hình nền.',
      pictureRemoved: 'Đã xóa ảnh.',
      pictureProblems: {
        unreadable: 'Không mở được tệp này. Hãy chọn ảnh JPG, PNG hoặc WebP.',
        tooLarge: 'Ảnh quá lớn. Hãy chọn ảnh dưới 40 MB.',
        notKept: 'Không lưu được ảnh trên máy này.'
      },
      blur: 'Độ mờ',
      strength: 'Độ đậm của hình',
      boxGlass: 'Độ trong của các khung',
      messageGlass: 'Độ trong của tin nhắn',
      glassHint: 'Quá 60% thì hình hiện rõ hơn, nhưng chữ có thể khó đọc hơn.',
      display: 'Hiển thị',
      textSize: 'Cỡ chữ',
      textSizes: { 90: 'Nhỏ', 100: 'Vừa', 115: 'Lớn', 130: 'Rất lớn' },
      animations: 'Hiệu ứng chuyển động',
      reset: 'Giao diện ban đầu',
      resetHint: 'Ảnh của bạn vẫn được giữ lại để chọn.',
      resetRun: 'Khôi phục',
      resetDone: 'Đã khôi phục.'
    },
    speech: {
      answers: 'Câu trả lời',
      speak: 'Khi nào đọc thành tiếng',
      speakModes: {
        always: 'Luôn đọc',
        voice: 'Chỉ khi tôi ra lệnh bằng giọng nói',
        never: 'Không đọc'
      },
      voiceTitle: 'Giọng và âm thanh',
      engine: {
        label: 'Bộ đọc',
        names: { piper: 'Piper', gemini: 'Gemini' },
        about: { piper: 'Có sẵn, miễn phí', gemini: 'Dùng API key của bạn' },
        toGoogle: 'Câu được đọc sẽ gửi tới Google và tính vào hạn mức của key Gemini.',
        noKey: 'Cần API key Gemini. Thêm key ở tab AI.',
        addKey: 'Mở tab AI',
        off: 'Máy chủ này chưa bật giọng Gemini.',
        noPiper: 'Máy chủ chưa cài giọng Piper.',
        chosenNoKey: 'Bạn đã chọn Gemini nhưng chưa có key, nên đang tạm đọc bằng Piper.',
        spokeBy: (engine: string): string => `Vừa đọc bằng ${engine}.`
      },
      /** Why Piper spoke instead of the chosen Gemini voice. */
      fallback: {
        'no-key': 'Piper đọc thay Gemini vì chưa có API key Gemini.',
        quota: 'Piper đọc thay Gemini vì key Gemini đã hết hạn mức.',
        refused: 'Piper đọc thay Gemini vì Google không nhận key Gemini.',
        unavailable: 'Piper đọc thay Gemini vì Gemini không đọc được.'
      } satisfies Record<TtsFallback, string>,
      voice: 'Giọng đọc',
      defaultVoice: 'Giọng mặc định (Piper)',
      savedVoice: (id: string): string => `Giọng đã lưu: ${id}`,
      voicesLoading: 'Đang tải danh sách giọng đọc…',
      voicesFailed: 'Không tải được danh sách giọng đọc.',
      voicesNone: 'Chưa có giọng đọc để chọn.',
      voiceMissing: 'Giọng đã lưu không có trong danh sách hiện tại.',
      voicesReload: 'Tải lại danh sách giọng',
      rate: 'Tốc độ đọc',
      volume: 'Âm lượng',
      speaker: 'Loa',
      speakerHint: 'Giọng của hệ thống luôn phát ra loa mặc định.',
      preview: 'Nghe thử',
      previewHint: 'Nghe thử với giọng, tốc độ, âm lượng và loa đang chọn.',
      stopPreview: 'Dừng',
      sample: 'Xin chào, đây là giọng mình sẽ dùng để đọc lịch cho bạn.',
      otherVoice: 'Giọng bạn chọn đang không đọc được, nên máy chủ tạm dùng giọng khác.',
      systemVoice: 'Máy chủ chưa có giọng đọc, nên app dùng giọng của hệ thống.',
      previewFailed: (reason: string): string => `Không đọc thử được: ${reason}`,
      sounds: {
        title: 'Âm thanh báo hiệu',
        about:
          'Mỗi việc có một âm riêng, để bạn nhận ra mà không cần nhìn. Bấm vào tên để nghe thử.',
        volume: 'Âm lượng báo hiệu',
        groups: {
          answerSounds: 'Khi trợ lý trả lời',
          touchSounds: 'Khi bạn thao tác',
          chimes: 'Khi micro bắt đầu và ngừng nghe'
        },
        listen: (name: string): string => `Nghe thử: ${name}`,
        names: {
          reply: 'Trả lời',
          created: 'Đã tạo lịch',
          updated: 'Đã sửa lịch',
          deleted: 'Đã xóa lịch',
          question: 'Hỏi lại bạn',
          problem: 'Không làm được',
          sent: 'Gửi tin nhắn',
          tap: 'Bấm nút',
          on: 'Bật',
          off: 'Tắt',
          cloud: 'Chuyển sang Cloud',
          local: 'Chuyển sang Local',
          listening: 'Bắt đầu nghe',
          waiting: 'Ngừng nghe'
        }
      }
    },
    microphone: {
      input: 'Thiết bị thu âm',
      device: 'Micro',
      test: 'Kiểm tra micro',
      testHint: 'Bấm rồi nói thử: thanh mức âm thanh phải chuyển động theo giọng bạn.',
      stopTest: 'Dừng kiểm tra',
      level: 'Mức âm thanh của micro',
      noiseSuppression: 'Giảm tiếng ồn xung quanh',
      autoGain: 'Tự chỉnh độ lớn của giọng nói',
      calling: 'Gọi trợ lý',
      wake: 'Chờ câu gọi',
      wakeHint:
        'Micro luôn bật khi chờ. Âm thanh chỉ được nghe trên máy này cho tới khi bạn nói câu gọi.',
      wakePhrase: 'Câu gọi trợ lý',
      wakePhraseHint: (example: string): string =>
        `Mỗi ngôn ngữ có câu gọi riêng, mặc định: “${example}”.`,
      wakePhraseSave: 'Lưu câu gọi',
      wakePhraseReset: 'Dùng câu mặc định',
      wakePhraseFailed: 'Không kiểm tra được câu gọi này. Hãy thử lại.',
      wakePhraseProblems: {
        'too-short': 'Câu gọi quá ngắn, dễ bị gọi nhầm. Hãy dùng từ 3 âm tiết trở lên.',
        'too-long': 'Câu gọi quá dài. Hãy dùng tối đa 6 từ.',
        'wrong-script': 'Câu gọi phải viết bằng tiếng Việt, chỉ gồm chữ cái.',
        'unknown-word': 'Máy chưa biết cách đọc câu này. Hãy chọn từ khác.'
      },
      awake: 'Ngừng nghe khi im lặng quá',
      awakeHint: 'Sau đó trợ lý quay lại chờ câu gọi.',
      shortcut: 'Phím tắt toàn hệ thống',
      shortcutHint: 'Bấm để bắt đầu hoặc dừng nghe, kể cả khi bạn đang ở ứng dụng khác.',
      shortcutNone: 'Không dùng',
      shortcutTaken: 'Ứng dụng khác đang dùng phím tắt này. Hãy chọn phím khác.'
    },
    ai: {
      guide: {
        title: 'Chọn AI cho trợ lý',
        about:
          'Trợ lý cần một AI để hiểu bạn nói gì. Cloud chạy trên mạng và cần một key miễn phí. Local chạy ngay trên máy này, không cần key nhưng máy phải đủ mạnh.',
        cloud: {
          title: 'Lấy API key Gemini miễn phí',
          open: 'Mở Google AI Studio',
          steps: {
            open: 'Mở trang Google AI Studio.',
            signIn:
              'Đăng nhập bằng tài khoản Google của bạn. Lần đầu vào trang, hãy đồng ý với điều khoản của Google.',
            create:
              'Bấm “Create API key” ở góc trên bên phải. Nếu danh sách đã có sẵn một key thì dùng luôn key đó.',
            copy: 'Bấm vào biểu tượng sao chép nằm cạnh key.'
          },
          pictures: {
            open: 'Hình minh họa: bấm nút ở đây, trang Google AI Studio mở ra trong trình duyệt.',
            signIn: 'Hình minh họa: chọn tài khoản Google của bạn, rồi đồng ý với điều khoản.',
            create: 'Hình minh họa: nút Create API key ở góc trên bên phải trang API Keys.',
            copy: 'Hình minh họa: biểu tượng sao chép ở cuối dòng của key.'
          },
          callout: 'Nhấn vào đây',
          paste: 'Dán key vào đây',
          pasteHint: (save: string): string => `Dán key vào đây rồi bấm ${save}`,
          notesTitle: 'Lưu ý',
          notes: {
            wait: 'Key mới tạo có thể cần khoảng 1 phút mới dùng được. Nếu bị báo lỗi, hãy đợi một lát rồi thử lại.',
            privacy:
              'Với gói miễn phí, Google có thể dùng nội dung bạn gửi để cải thiện sản phẩm của họ.',
            account:
              'Tài khoản của trường học hoặc công ty có thể không được phép tạo key. Khi đó hãy dùng Gmail cá nhân.'
          }
        }
      },
      engine: {
        title: 'Model trả lời bạn',
        cloud: 'Cloud',
        local: 'Local',
        cloudAbout: 'Model lớn trên mạng',
        localAbout: 'Chạy ngay trên máy này',
        inUse: 'Đang dùng',
        choose: 'Bấm để dùng',
        noKey: 'Chưa có API key',
        noModel: 'Chưa tải về',
        downloading: (percent: number): string => `Đang tải: ${percent}%`
      },
      title: 'LLM trực tuyến (API key của bạn)',
      about:
        'Mô hình lớn của Gemini, ChatGPT, Claude, OpenRouter hoặc DeepSeek. Ngoài lịch, trợ lý còn trả lời câu hỏi, viết, dịch, tính toán, lên kế hoạch nhiều buổi và đặt tên tóm tắt cho các cuộc trò chuyện.',
      provider: 'Nhà cung cấp',
      withKey: (provider: string): string => `${provider} · đã có key`,
      active: (model: string): string => `Đang bật (${model}).`,
      inactive:
        'LLM đang tắt: trợ lý chỉ hiểu các mẫu câu về lịch có sẵn. Thêm API key của bạn để bật.',
      otherActive: (active: string): string => `Đang dùng ${active}.`,
      switchTo: (active: string, provider: string): string =>
        `Đang dùng ${active}. Thêm API key ${provider} để chuyển sang.`,
      rulesOnly: 'Máy chủ này không dùng AI để hiểu câu lệnh.',
      key: (provider: string): string => `API key ${provider}`,
      keyPlaceholder: 'Dán API key vào đây',
      getKey: (provider: string): string => `Lấy key tại trang của ${provider}`,
      savedKey: (last: string): string => `Key đã lưu: …${last}.`,
      recognized: (provider: string): string =>
        `Đây là key của ${provider} nên đã chọn ${provider}.`,
      stored: (provider: string): string =>
        `Key được kiểm tra với ${provider}, mã hóa trên máy chủ và không hiện lại. Tin nhắn và câu trả lời được gửi tới ${provider}, tính vào hạn mức của key; tin nhắn của các cuộc trò chuyện trước cũng được gửi để đặt tên cho chúng. LLM không nhận được nội dung đang có trong lịch của bạn.`,
      geminiVoices:
        'Lưu key không đổi giọng đọc. Muốn nghe giọng Gemini, chọn Gemini ở tab Âm thanh; khi đó câu được đọc cũng gửi tới Google.',
      saveKey: 'Lưu key',
      replaceKey: 'Thay key',
      checking: 'Đang kiểm tra key…',
      keySaved: 'Key hợp lệ và đã được lưu.',
      keyLoading: 'Đang đọc trạng thái key…',
      keyLoadFailed: 'Không đọc được trạng thái key.',
      model: 'Model',
      defaultModel: (model: string): string => `${model} (mặc định)`,
      test: 'Key còn dùng được không',
      testHint: (provider: string): string =>
        `Gửi một câu hỏi rất ngắn tới ${provider} bằng key đã lưu.`,
      testRun: 'Kiểm tra',
      testing: (provider: string): string => `Đang hỏi ${provider}…`,
      results: {
        ok: 'Key đang hoạt động tốt.',
        refused: 'Nhà cung cấp không còn chấp nhận key này. Hãy thay bằng key khác.',
        quota:
          'Key đã hết hạn mức hoặc hết tiền. Trong lúc chờ, trợ lý chỉ hiểu các mẫu câu có sẵn.',
        'no-model': 'Key này không dùng được model đang chọn. Hãy đổi model.',
        unavailable: 'Nhà cung cấp chưa trả lời được lúc này. Hãy thử lại sau.'
      },
      remove: 'Xóa key đã lưu',
      removeHint: 'LLM sẽ tắt cho tới khi bạn thêm key khác.',
      removeHintOther: 'Trợ lý sẽ dùng key khác mà bạn đã lưu.',
      removeKey: 'Xóa key',
      keyRemoved: 'Đã xóa key.',
      local: {
        title: 'SLM trên máy này (chạy local)',
        summary:
          'Chọn một mô hình nhỏ và tải về một lần. Nó chạy ngay trên máy, không cần API key, và tin nhắn không gửi tới nhà cung cấp AI nào. Vì nhỏ nên dễ sai hơn LLM trực tuyến ở những câu khó; chạy nhanh nhất trên máy có card đồ họa rời.',
        models: {
          'qwen3.5:2b': 'Nhẹ nhất, hợp máy yếu. Dễ nhầm hơn ở câu dài.',
          'qwen3.5:4b': 'Nên dùng: cân bằng giữa tốc độ và độ chính xác.',
          'gemma3:4b': 'Mô hình nhỏ của Google.',
          'qwen3.5:9b': 'Lớn nhất ở đây, cần máy mạnh.'
        } satisfies Record<LocalModelId, string>,
        about: (size: string, model: string): string => `${size} · ${model}`,
        noRuntime:
          'Ứng dụng miễn phí để tải và chạy các model bên dưới. Hãy cài hoặc mở Ollama; mục này sẽ tự nhận ra.',
        getRuntime: 'Tải Ollama',
        withRuntime: (size: string): string =>
          `Lần đầu app tải kèm Ollama (${size}), chương trình chạy model trên máy.`,
        download: 'Tải về',
        progress: (percent: number, done: string, size: string): string =>
          `Đang tải: ${percent}% (${done} / ${size})`,
        progressHint: 'Bạn có thể đóng Cài đặt, app vẫn tải tiếp. Tải xong sẽ tự bật.',
        progressHintOther:
          'Bạn có thể đóng Cài đặt, app vẫn tải tiếp. Tải xong, bấm Dùng để đổi sang model này.',
        cancelDownload: 'Hủy tải',
        problems: {
          'disk-full': 'Ổ đĩa không đủ chỗ để tải model.',
          outdated: 'Bản Ollama trên máy quá cũ cho model này. Hãy cập nhật Ollama rồi tải lại.',
          'download-failed': 'Chưa tải xong model. Bấm tải lại để tiếp tục phần còn thiếu.'
        },
        on: 'Mọi câu bạn nói đều do model này đọc: mất vài giây nếu máy có card đồ họa rời, lâu hơn nhiều nếu không. Riêng câu trả lời cho câu hỏi trợ lý đang chờ (như “có”, “không”) và câu sửa nhanh lịch vừa tạo (như “à nhầm, 4 giờ”) thì được xử lý ngay.',
        memory: {
          loaded: 'Đang dùng, đã sẵn sàng trong bộ nhớ.',
          loading: 'Đang dùng, đang nạp vào bộ nhớ…',
          empty: 'Đang dùng. Model sẽ được nạp khi bạn hỏi.'
        },
        off: 'Đã tải về.',
        use: 'Dùng',
        useModel: (model: string): string => `Dùng ${model}`,
        instead:
          'Đang dùng model local. Chọn Cloud ở mục “Model trả lời bạn” để dùng LLM trực tuyến.',
        test: (model: string): string => `Thử ${model}`,
        testHint: 'Hỏi model một câu ngắn ngay trên máy này, kể cả khi bạn đang dùng Cloud.',
        testRun: 'Chạy thử',
        testing: (model: string): string =>
          `Đang hỏi ${model}… Lần đầu lâu hơn vì phải nạp model vào bộ nhớ.`,
        testOk: (model: string, seconds: string, reply: string): string =>
          `${model} trả lời sau ${seconds} giây: “${reply}”`,
        testProblems: {
          'no-runtime': 'Không thấy Ollama đang chạy. Hãy mở Ollama rồi thử lại.',
          'not-installed': 'Model chưa có trên máy. Hãy tải về trước.',
          'no-answer': 'Model không trả lời. Hãy thử lại, hoặc khởi động lại Ollama.'
        },
        removeHint: (model: string, size: string): string =>
          `Xóa ${model} sẽ giải phóng khoảng ${size}. Các ứng dụng khác dùng chung Ollama cũng không còn model này.`,
        removeButton: 'Xóa',
        removeFailed: 'Chưa xóa được model. Hãy thử lại.'
      },
      hardware: {
        checking: 'Đang kiểm tra cấu hình máy…',
        failed: 'Chưa đọc được cấu hình của máy này.',
        machine: (ram: string, cpu: string, gpu: string, disk: string): string =>
          `Máy này có RAM ${ram}, CPU ${cpu}, ${gpu}, ổ đĩa còn trống ${disk}.`,
        unknown: 'chưa rõ',
        threads: (count: string): string => `${count} luồng`,
        gpu: (name: string, memory: string): string => `card đồ họa ${name} (${memory})`,
        someGpu: (memory: string): string => `card đồ họa (${memory})`,
        gpuMemoryUnknown: 'chưa rõ bộ nhớ',
        gpuShared: 'dùng chung RAM',
        noGpu: 'không có card đồ họa rời',
        gpuUnknown: 'card đồ họa chưa rõ',
        fitFor: 'Với máy này:',
        fit: {
          good: 'Phù hợp',
          slow: 'Chạy được nhưng chậm',
          'too-weak': 'Không đủ RAM',
          'no-room': 'Không đủ chỗ trống',
          unknown: 'Chưa rõ'
        },
        fits: 'Mức phù hợp của từng model với máy này',
        recommended: 'Nên dùng cho máy này',
        installed: (model: string): string => `${model} đã có trên máy.`,
        inUse: (model: string): string => `Đang dùng ${model}.`,
        downloading: (model: string, percent: number): string => `Đang tải ${model}: ${percent}%.`,
        tooWeak: 'Máy chưa đủ mạnh để chạy AI trên máy. Nên dùng Cloud.',
        useCloud: 'Dùng Cloud',
        slow: 'Máy không có card đồ họa đủ mạnh nên AI chạy bằng CPU: mỗi câu trả lời có thể mất 10 đến 20 giây. Cloud nhanh hơn.',
        noRoom: (free: string, need: string): string =>
          `Ổ đĩa chỉ còn trống ${free}, chưa đủ để tải model nào: cần ít nhất ${need}. Hãy dọn bớt ổ đĩa.`,
        noRuntime:
          'Ollama, chương trình miễn phí để chạy AI trên máy, chưa chạy. Hãy mở Ollama, hoặc tải và cài nếu máy chưa có; mục này sẽ tự nhận ra.'
      }
    },
    calendar: {
      source: 'Lịch đang dùng',
      google: 'Google Calendar',
      googleOn: (email: string): string => `Đang dùng Google Calendar của ${email}.`,
      googleLost: 'Quyền truy cập đã mất. Hãy kết nối lại để tiếp tục dùng Google Calendar.',
      googleOff: 'Bạn đang dùng lịch nội bộ của app.',
      googleUnavailable: 'Máy chủ này chưa bật đăng nhập Google. Bạn đang dùng lịch nội bộ.',
      connect: 'Kết nối Google',
      reconnect: 'Kết nối lại',
      connecting: 'Hãy hoàn tất đăng nhập trên trình duyệt…',
      disconnect: 'Ngắt kết nối',
      disconnectText: 'App sẽ chuyển sang lịch nội bộ. Các sự kiện trên Google không bị xóa.',
      events: 'Sự kiện',
      timeZone: 'Múi giờ của lịch',
      timeZoneRegions: {
        Asia: 'Châu Á',
        Europe: 'Châu Âu',
        America: 'Châu Mỹ',
        Africa: 'Châu Phi',
        Australia: 'Úc',
        Pacific: 'Thái Bình Dương',
        Atlantic: 'Đại Tây Dương',
        Indian: 'Ấn Độ Dương',
        Antarctica: 'Nam Cực',
        Arctic: 'Bắc Cực',
        Other: 'Khác'
      },
      length: 'Thời lượng mặc định',
      lengthHint:
        'Dùng khi bạn không nói sự kiện kéo dài bao lâu. Riêng gọi điện và cà phê tối đa 30 phút.',
      confirmation: 'Hỏi trước khi sửa, xóa, hoặc tạo sự kiện bằng giọng nói',
      confirmationOn: 'Trợ lý chờ bạn xác nhận rồi mới thay đổi lịch.',
      confirmationOff: 'Trợ lý thay đổi lịch ngay, không hỏi lại.'
    },
    account: {
      profile: 'Đang đăng nhập',
      signOut: 'Đăng xuất',
      signOutHint: 'Chỉ trên máy này.',
      signOutAll: 'Đăng xuất khỏi mọi thiết bị',
      signOutAllHint: 'Các thiết bị khác sẽ phải đăng nhập lại trong ít phút nữa.',
      signOutAllText: 'Máy này cũng sẽ đăng xuất ngay.',
      signOutAllConfirm: 'Đăng xuất tất cả',
      data: 'Dữ liệu của bạn',
      export: 'Tải dữ liệu về máy',
      exportHint: 'Một tệp JSON gồm hồ sơ, cài đặt, lịch nội bộ và lịch sử hội thoại.',
      exportRun: 'Tải về',
      exported: 'Đã lưu tệp.',
      clear: 'Xóa toàn bộ lịch sử hội thoại',
      clearHint: 'Các sự kiện trong lịch không bị xóa.',
      clearText: 'Bạn sẽ không thể khôi phục các cuộc trò chuyện.',
      clearRun: 'Xóa lịch sử',
      cleared: 'Đã xóa toàn bộ lịch sử hội thoại.',
      remove: 'Xóa tài khoản',
      removeHint: 'Xóa vĩnh viễn tài khoản, lịch nội bộ, lịch sử và API key đã lưu.',
      removeText: (email: string): string =>
        `Không thể khôi phục. Các sự kiện trên Google không bị xóa. Nhập ${email} để xác nhận.`,
      removeRun: 'Xóa vĩnh viễn',
      emailLabel: 'Email của bạn'
    },
    feedback: {
      about: 'Gửi cho nhóm phát triển, kèm email tài khoản của bạn để nhóm có thể trả lời.',
      kind: 'Loại',
      kinds: { idea: 'Góp ý', bug: 'Báo lỗi' },
      message: 'Nội dung',
      ask: {
        idea: 'Bạn muốn ứng dụng làm thêm hay làm khác điều gì?',
        bug: 'Bạn đã làm gì, và ứng dụng đã làm gì?'
      },
      full: (max: number): string => `Đã đủ ${max} ký tự, không viết thêm được.`,
      details: 'Kèm thông tin kỹ thuật',
      detailsHint: 'Giúp tìm lỗi nhanh hơn. Không có nội dung trò chuyện, lịch hay API key.',
      reading: 'Đang đọc…',
      version: 'Phiên bản',
      system: 'Hệ điều hành',
      language: 'Ngôn ngữ',
      model: 'Model AI',
      noModel: 'không có hoặc chưa rõ',
      errors: 'Lỗi gần đây',
      noErrors: 'không có',
      send: 'Gửi',
      sending: 'Đang gửi…',
      sent: 'Đã gửi. Cảm ơn bạn!',
      copy: 'Sao chép để gửi cách khác'
    },
    about: {
      app: 'Ứng dụng',
      version: 'Phiên bản',
      server: 'Máy chủ',
      connection: 'Kết nối',
      checking: 'Đang kiểm tra kết nối…',
      online: (ms: number): string => `Đã kết nối, phản hồi sau ${ms} mili giây.`,
      check: 'Kiểm tra lại',
      localSpeech: 'Nghe câu gọi trên máy',
      installed: 'Đã cài cho ngôn ngữ đang dùng.',
      reset: 'Đặt lại cài đặt của máy này',
      resetHint:
        'Đưa giao diện, giọng đọc, micro, câu gọi và phím tắt của máy này về ban đầu. Cài đặt của tài khoản giữ nguyên.',
      resetText: 'Các lựa chọn hiện tại và ảnh nền bạn đã thêm trên máy này sẽ mất.',
      resetRun: 'Đặt lại',
      resetDone: 'Đã đặt lại.'
    }
  },
  errors: {
    UNAUTHORIZED: 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.',
    INVALID_GRANT: 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.',
    GOOGLE_REAUTH_REQUIRED: 'Quyền truy cập Google Calendar đã mất. Hãy kết nối lại Google.',
    GOOGLE_NOT_CONFIGURED: 'Máy chủ chưa cấu hình đăng nhập Google.',
    RATE_LIMITED: 'Bạn thao tác quá nhanh. Hãy thử lại sau ít giây.',
    STT_UNAVAILABLE: 'Máy chủ chưa bật nhận dạng giọng nói.',
    TTS_UNAVAILABLE: 'Máy chủ chưa bật giọng đọc.',
    INVALID_API_KEY:
      'Key không hợp lệ. Hãy xem đã chọn đúng nhà cung cấp chưa, rồi sao chép lại key.',
    GEMINI_KEY_REQUIRED: 'Tính năng này cần API key Gemini của bạn. Hãy thêm key trong Cài đặt.',
    LLM_KEY_REQUIRED: 'Chưa có key của nhà cung cấp này. Hãy thêm key trong Cài đặt.',
    UPSTREAM_ERROR: 'Dịch vụ bên ngoài đang lỗi. Hãy thử lại sau.',
    SERVICE_UNAVAILABLE: 'Máy chủ đang bận. Hãy thử lại sau.',
    PAYLOAD_TOO_LARGE: 'Nội dung quá dài.',
    UNSUPPORTED_MEDIA_TYPE: 'Định dạng âm thanh không được hỗ trợ.',
    VALIDATION_ERROR: 'Dữ liệu gửi lên không hợp lệ.',
    NOT_FOUND: 'Không tìm thấy dữ liệu.',
    FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này.',
    CONFLICT: 'Dữ liệu vừa bị thay đổi ở nơi khác. Hãy thử lại.',
    INTERNAL_ERROR: 'Máy chủ gặp lỗi. Hãy thử lại sau.',
    BACKEND_UNREACHABLE: 'Không kết nối được tới máy chủ. Hãy kiểm tra kết nối rồi thử lại.',
    TIMEOUT: 'Máy chủ phản hồi quá lâu. Hãy thử lại.',
    SIGN_IN_TIMEOUT: 'Hết thời gian chờ đăng nhập trên trình duyệt.',
    SIGN_IN_CANCELLED: 'Đã hủy đăng nhập.',
    DEV_LOGIN_UNAVAILABLE: 'Máy chủ chưa bật đăng nhập thử nghiệm.',
    access_denied: 'Bạn đã từ chối cấp quyền Google.',
    unverified_email: 'Email Google chưa được xác minh.',
    account_conflict: 'Email này đã gắn với một tài khoản Google khác.',
    temporarily_unavailable: 'Dịch vụ đăng nhập tạm thời không khả dụng.',
    server_error: 'Đăng nhập thất bại do lỗi máy chủ.'
  },
  /** Which language model answers. */
  model: {
    cloud: 'Cloud',
    local: 'Local',
    off: 'Chưa bật AI',
    loading: 'đang nạp…',
    noRuntime: 'Ollama chưa chạy',
    usesCloud: (name: string): string => `Đang dùng model cloud ${name}`,
    usesLocal: (name: string): string => `Đang dùng model local ${name}, chạy trên máy này`,
    usesNone: 'Trợ lý chỉ hiểu các mẫu câu về lịch có sẵn',
    change: 'Bấm để đổi model.',
    toCloud: (name: string): string =>
      `Đã chuyển sang Cloud: ${name}. Tin nhắn được gửi tới nhà cung cấp của model.`,
    toLocal: (name: string): string =>
      `Đã chuyển sang Local: ${name}. Model chạy ngay trên máy này.`,
    toNone: 'Đã tắt AI. Trợ lý chỉ hiểu các mẫu câu về lịch có sẵn.',
    byCloud: (name: string): string => `Model cloud ${name} trả lời`,
    byLocal: (name: string): string => `Model local ${name} trả lời, trên máy này`
  },
  unknownError: 'Đã xảy ra lỗi không xác định.',
  errorWithCode: (code: string): string => `Lỗi: ${code}`,
  /** Asked to try the model: the answer is easy to check. What it says about itself is often wrong. */
  localLlmTest: 'Thủ đô của Việt Nam là thành phố nào? Trả lời bằng một câu ngắn.',
  commandEmpty: 'Câu lệnh trống.',
  commandTooLong: (max: number): string => `Câu lệnh dài quá ${max} ký tự.`,
  browser: {
    signedIn: 'Đăng nhập thành công. Bạn có thể đóng tab này và quay lại ứng dụng.',
    signInFailed: 'Đăng nhập thất bại. Hãy quay lại ứng dụng Voice Calendar Agent.'
  }
}

export type Messages = typeof vi
