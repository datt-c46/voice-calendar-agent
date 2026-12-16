/**
 * The conversations of `docs/demo-scenarios.md`: what is said, what the assistant answers, what the calendar holds
 * afterwards. `pnpm demo:check` has them with a real server; the document is written from them (`--write`).
 * They follow one another: each one goes on with the calendar the one before it left, starting with an empty one.
 *
 * "[ngày mai]", "[ngày mốt]" and "[buổi đầu]" (the first lesson) stand for the real day, written as the assistant does.
 */
export type DemoLanguage = 'vi' | 'en' | 'zh'

export type DemoStep = {
  /** A part of the answer: the whole of it, unless it is long. */
  reply: string
  /** The answer is worded another way each time: one of these is it. */
  orElse?: string[]
} & ({ say: string } | { press: string })

export interface DemoScenario {
  title: string
  /** What it shows, for the one who watches. */
  shows: string
  language?: DemoLanguage
  steps: DemoStep[]
  /** Every event of the calendar afterwards, by its start; a repeating one once, with how often it is there. */
  calendar: string[]
}

const CHECKUP = '[ngày mai] 09:00 - 10:00 Khám răng'
const ADVISOR = '[ngày mốt] 11:00 - 12:00 Gặp giảng viên hướng dẫn'
const DINNER = '[ngày mốt] 19:00 - 20:00 Ăn tối với Lan'
const FORM_10 = '[ngày mai] 10:00 - 11:00 Nộp hồ sơ bảo hiểm (nhắc trước 15 phút)'
const FORM_15 = '[ngày mai] 15:00 - 16:00 Nộp hồ sơ bảo hiểm (nhắc trước 15 phút)'
const CALL =
  '[ngày mai] 11:00 - 11:30 Gọi điện với khách hàng (ghi chú: Chuẩn bị báo giá / Tôi cần phải mang theo điện thoại)'
const MEETING =
  '[ngày mai] 17:00 - 18:30 Họp nhóm đồ án (hội trường lớn, nhắc trước 30 phút, màu xanh lá)'
const MEETING_COPY =
  '[ngày mốt] 17:00 - 18:30 Họp nhóm đồ án (hội trường lớn, nhắc trước 30 phút, màu xanh lá)'
const SYNC = '[ngày mai] 17:00 - 17:45 Team sync (nhắc trước 10 phút)'
const XIAOMING = '[ngày mai] 19:00 - 20:00 和小明吃饭'

export const SCENARIOS: DemoScenario[] = [
  {
    title: 'Đặt lịch bằng một câu',
    shows:
      'Một câu nói thường ngày có đủ tên, giờ, nơi, thông báo và màu; trợ lý tách đúng từng phần.',
    steps: [
      {
        say: 'Thêm lịch họp nhóm đồ án lúc 3 giờ chiều mai ở thư viện, nhắc trước 30 phút, màu đỏ',
        reply:
          'Đã tạo lịch "Họp nhóm đồ án" (15:00 - 16:00, [ngày mai]). Nhắc trước 30 phút, màu đỏ.'
      }
    ],
    calendar: ['[ngày mai] 15:00 - 16:00 Họp nhóm đồ án (thư viện, nhắc trước 30 phút, màu đỏ)']
  },
  {
    title: 'Thiếu giờ thì hỏi lại',
    shows:
      'Câu chưa có giờ thì trợ lý không tự đoán mà đưa ra các giờ còn trống để bấm chọn, hoặc nghe câu trả lời. ' +
      'Nó hiểu theo việc đang nói: "7 giờ" của bữa tối là 19:00.',
    steps: [
      {
        say: 'Đặt lịch khám răng ngày mai',
        reply: 'Bạn muốn đặt lịch "Khám răng" vào mấy giờ ngày [ngày mai]?'
      },
      { say: '9 giờ sáng', reply: 'Đã tạo lịch "Khám răng" (09:00 - 10:00, [ngày mai]).' },
      {
        say: 'Đặt lịch gặp giảng viên hướng dẫn vào ngày mốt',
        reply: 'Bạn muốn đặt lịch "Gặp giảng viên hướng dẫn" vào mấy giờ ngày [ngày mốt]?'
      },
      {
        press: '11:00',
        reply: 'Đã tạo lịch "Gặp giảng viên hướng dẫn" (11:00 - 12:00, [ngày mốt]).'
      },
      {
        say: 'Đặt lịch ăn tối với Lan ngày mốt',
        reply: 'Bạn muốn đặt lịch "Ăn tối với Lan" vào mấy giờ ngày [ngày mốt]?'
      },
      { say: '7 giờ', reply: 'Đã tạo lịch "Ăn tối với Lan" (19:00 - 20:00, [ngày mốt]).' }
    ],
    calendar: [
      CHECKUP,
      '[ngày mai] 15:00 - 16:00 Họp nhóm đồ án (thư viện, nhắc trước 30 phút, màu đỏ)',
      ADVISOR,
      DINNER
    ]
  },
  {
    title: 'Một câu, nhiều lịch',
    shows: 'Hai giờ trong một câu thành hai lịch, và "cả hai" ở câu sau là hai lịch vừa tạo.',
    steps: [
      {
        say: 'Thêm lịch nộp hồ sơ bảo hiểm vào ngày mai, lúc 10 giờ sáng và 3 giờ chiều, có thông báo luôn',
        reply:
          'Đã tạo 2 lịch:\n• Nộp hồ sơ bảo hiểm (10:00 - 11:00, [ngày mai])\n• Nộp hồ sơ bảo hiểm (15:00 - 16:00, [ngày mai])\nNhắc trước 30 phút.'
      },
      {
        say: 'cả hai nhắc trước 15 phút nhé',
        reply:
          'Đã cập nhật lịch "Nộp hồ sơ bảo hiểm" (10:00 - 11:00, [ngày mai]): nhắc trước 15 phút.\nĐã cập nhật lịch "Nộp hồ sơ bảo hiểm" (15:00 - 16:00, [ngày mai]): nhắc trước 15 phút.'
      }
    ],
    calendar: [
      CHECKUP,
      FORM_10,
      '[ngày mai] 15:00 - 16:00 Họp nhóm đồ án (thư viện, nhắc trước 30 phút, màu đỏ)',
      FORM_15,
      ADVISOR,
      DINNER
    ]
  },
  {
    title: 'Thêm ghi chú bằng câu nói tự nhiên',
    shows:
      'Câu dài, nói vòng vẫn tìm đúng lịch, và ghi chú mới được thêm vào sau ghi chú cũ chứ không đè lên.',
    steps: [
      {
        say: 'Đặt lịch gọi điện với khách hàng lúc 11 giờ sáng mai, ghi chú chuẩn bị báo giá',
        reply: 'Đã tạo lịch "Gọi điện với khách hàng" (11:00 - 11:30, [ngày mai]).'
      },
      {
        say: 'Cái lịch gọi điện với khách hàng ngày mai á bạn thêm vào mô tả giúp tôi là tôi cần phải mang theo điện thoại nữa',
        reply:
          'Bạn có muốn cập nhật lịch "Gọi điện với khách hàng" (11:00 - 11:30, [ngày mai]): thêm vào ghi chú "Tôi cần phải mang theo điện thoại"?'
      },
      {
        say: 'có',
        reply:
          'Đã cập nhật lịch "Gọi điện với khách hàng" (11:00 - 11:30, [ngày mai]): thêm vào ghi chú "Tôi cần phải mang theo điện thoại".'
      }
    ],
    calendar: [
      CHECKUP,
      FORM_10,
      CALL,
      '[ngày mai] 15:00 - 16:00 Họp nhóm đồ án (thư viện, nhắc trước 30 phút, màu đỏ)',
      FORM_15,
      ADVISOR,
      DINNER
    ]
  },
  {
    title: 'Dời lịch, đổi ý giữa chừng, sửa chi tiết',
    shows:
      'Trợ lý đọc lại thay đổi và chờ "có" rồi mới ghi. Đổi ý ngay trong câu trả lời thì trợ lý sửa lại đề nghị.',
    steps: [
      {
        say: 'Dời họp nhóm đồ án sang 4 giờ chiều mai',
        reply:
          'Bạn có muốn đổi lịch "Họp nhóm đồ án" (15:00 - 16:00, [ngày mai]) thành 16:00 - 17:00, [ngày mai]?'
      },
      {
        say: 'không phải, 5 giờ chiều cơ',
        reply:
          'Bạn có muốn đổi lịch "Họp nhóm đồ án" (15:00 - 16:00, [ngày mai]) thành 17:00 - 18:00, [ngày mai]?'
      },
      { say: 'có', reply: 'Đã cập nhật lịch "Họp nhóm đồ án" (17:00 - 18:00, [ngày mai]).' },
      {
        say: 'kéo dài họp nhóm đồ án thêm 30 phút',
        reply:
          'Bạn có muốn đổi lịch "Họp nhóm đồ án" (17:00 - 18:00, [ngày mai]) thành 17:00 - 18:30, [ngày mai]?'
      },
      { say: 'có', reply: 'Đã cập nhật lịch "Họp nhóm đồ án" (17:00 - 18:30, [ngày mai]).' },
      {
        say: 'đổi địa điểm họp nhóm đồ án thành hội trường lớn và gắn màu xanh lá',
        reply:
          'Bạn có muốn cập nhật lịch "Họp nhóm đồ án" (17:00 - 18:30, [ngày mai]): màu xanh lá, địa điểm hội trường lớn?'
      },
      {
        say: 'có',
        reply:
          'Đã cập nhật lịch "Họp nhóm đồ án" (17:00 - 18:30, [ngày mai]): màu xanh lá, địa điểm hội trường lớn.'
      }
    ],
    calendar: [CHECKUP, FORM_10, CALL, FORM_15, MEETING, ADVISOR, DINNER]
  },
  {
    title: 'Nói tắt về lịch vừa đặt',
    shows: 'Không cần nhắc lại tên lịch: trợ lý nhớ đang nói về lịch nào.',
    steps: [
      {
        say: 'Đặt lịch cà phê với Nam lúc 8 giờ sáng ngày mốt',
        reply: 'Đã tạo lịch "Cà phê với Nam" (08:00 - 08:30, [ngày mốt]).'
      },
      {
        say: 'thôi để 10 giờ đi',
        reply:
          'Bạn có muốn đổi lịch "Cà phê với Nam" (08:00 - 08:30, [ngày mốt]) thành 10:00 - 10:30, [ngày mốt]?'
      },
      { say: 'có', reply: 'Đã cập nhật lịch "Cà phê với Nam" (10:00 - 10:30, [ngày mốt]).' },
      {
        say: 'thôi không đặt nữa',
        reply: 'Bạn có chắc muốn xóa lịch "Cà phê với Nam" (10:00 - 10:30, [ngày mốt])?'
      },
      { say: 'có', reply: 'Đã xóa lịch "Cà phê với Nam" (10:00 - 10:30, [ngày mốt]).' }
    ],
    calendar: [CHECKUP, FORM_10, CALL, FORM_15, MEETING, ADVISOR, DINNER]
  },
  {
    title: 'Hỏi lịch và giờ rảnh',
    shows: 'Xem theo ngày, hỏi lịch đầu tiên, hỏi một giờ hay cả buổi có rảnh không.',
    steps: [
      {
        say: 'Ngày mai tôi có lịch gì?',
        reply:
          'Bạn có 5 lịch vào [ngày mai]:\n• Khám răng (09:00 - 10:00, [ngày mai])\n• Nộp hồ sơ bảo hiểm (10:00 - 11:00, [ngày mai])\n• Gọi điện với khách hàng (11:00 - 11:30, [ngày mai])\n• Nộp hồ sơ bảo hiểm (15:00 - 16:00, [ngày mai])\n• Họp nhóm đồ án (17:00 - 18:30, [ngày mai])'
      },
      {
        say: 'Ngày mai lịch đầu tiên là gì?',
        reply: 'Lịch đầu tiên vào [ngày mai] của bạn là "Khám răng" (09:00 - 10:00, [ngày mai]).'
      },
      {
        say: '3 giờ chiều mai tôi có rảnh không?',
        reply:
          'Bạn bận trong khoảng 15:00 - 16:00, [ngày mai]:\n• Nộp hồ sơ bảo hiểm (15:00 - 16:00, [ngày mai])'
      },
      {
        say: 'Sáng mốt tôi có rảnh không?',
        reply:
          'Bạn bận trong khoảng 06:00 - 12:00, [ngày mốt]:\n• Gặp giảng viên hướng dẫn (11:00 - 12:00, [ngày mốt])'
      }
    ],
    calendar: [CHECKUP, FORM_10, CALL, FORM_15, MEETING, ADVISOR, DINNER]
  },
  {
    title: 'Trùng tên thì hỏi, không có thì nói không có',
    shows:
      'Trợ lý không xóa nhầm: có hai lịch cùng tên thì hỏi lịch nào, trả lời "không" thì giữ nguyên.',
    steps: [
      {
        say: 'Nhân bản lịch họp nhóm đồ án sang ngày mốt',
        reply:
          'Đã tạo lịch "Họp nhóm đồ án" (17:00 - 18:30, [ngày mốt]). Nhắc trước 30 phút, màu xanh lá.'
      },
      {
        say: 'Giúp tôi xóa lịch họp nhóm đồ án',
        reply:
          'Có 2 lịch có thể phù hợp, bạn muốn xóa lịch nào?\n1. Họp nhóm đồ án (17:00 - 18:30, [ngày mai])\n2. Họp nhóm đồ án (17:00 - 18:30, [ngày mốt])'
      },
      {
        say: 'số 2',
        reply: 'Bạn có chắc muốn xóa lịch "Họp nhóm đồ án" (17:00 - 18:30, [ngày mốt])?'
      },
      { say: 'không', reply: 'Đã hủy thao tác, lịch "Họp nhóm đồ án" được giữ nguyên.' },
      { say: 'Giúp tôi xóa lịch đá bóng', reply: 'Không tìm thấy lịch phù hợp để xóa.' }
    ],
    calendar: [CHECKUP, FORM_10, CALL, FORM_15, MEETING, ADVISOR, MEETING_COPY, DINNER]
  },
  {
    title: 'Xóa nhiều lịch một lần',
    shows: 'Chọn nhiều lịch trong một câu (hoặc bấm chọn nhiều dòng), xác nhận một lần.',
    steps: [
      {
        say: 'Giúp tôi xóa lịch ngày mai',
        reply:
          'Có 5 lịch có thể phù hợp, bạn muốn xóa lịch nào?\n1. Khám răng (09:00 - 10:00, [ngày mai])\n2. Nộp hồ sơ bảo hiểm (10:00 - 11:00, [ngày mai])'
      },
      {
        say: 'số 1 và số 2',
        reply:
          'Bạn có chắc muốn xóa 2 lịch sau?\n• Khám răng (09:00 - 10:00, [ngày mai])\n• Nộp hồ sơ bảo hiểm (10:00 - 11:00, [ngày mai])'
      },
      {
        say: 'có',
        reply:
          'Đã xóa 2 lịch:\n• Khám răng (09:00 - 10:00, [ngày mai])\n• Nộp hồ sơ bảo hiểm (10:00 - 11:00, [ngày mai])'
      }
    ],
    calendar: [CALL, FORM_15, MEETING, ADVISOR, MEETING_COPY, DINNER]
  },
  {
    title: 'Lịch lặp lại',
    shows:
      'Hiểu "thứ 2, 4, 6 hàng tuần", giới hạn số lần, đổi tất cả các buổi hoặc chỉ xóa một buổi.',
    steps: [
      {
        say: 'Đặt lịch học tiếng Anh thứ 2, 4, 6 hàng tuần lúc 7 giờ tối',
        reply:
          'Đã tạo lịch "Học tiếng Anh" (19:00 - 20:00, [buổi đầu]). Lặp lại vào Thứ Hai, Thứ Tư và Thứ Sáu hàng tuần.'
      },
      {
        say: 'cho lịch học tiếng Anh lặp 10 lần thôi',
        reply:
          'Bạn có muốn cập nhật lịch "Học tiếng Anh" (19:00 - 20:00, [buổi đầu]): lặp lại vào Thứ Hai, Thứ Tư và Thứ Sáu hàng tuần, 10 lần?'
      },
      {
        say: 'có',
        reply:
          'Đã cập nhật lịch "Học tiếng Anh" (19:00 - 20:00, [buổi đầu]): lặp lại vào Thứ Hai, Thứ Tư và Thứ Sáu hàng tuần, 10 lần.'
      },
      {
        say: 'đổi lịch học tiếng Anh sang 8 giờ tối',
        reply:
          'Lịch này lặp lại vào Thứ Hai, Thứ Tư và Thứ Sáu hàng tuần, 10 lần, bạn muốn đổi lần nào?'
      },
      {
        say: 'tất cả',
        reply: 'Đã cập nhật tất cả các lần của lịch "Học tiếng Anh" (20:00 - 21:00, [buổi đầu]'
      },
      {
        say: 'giúp tôi xóa lịch học tiếng Anh',
        reply:
          'Lịch "Học tiếng Anh" lặp lại vào Thứ Hai, Thứ Tư và Thứ Sáu hàng tuần, 10 lần, bạn muốn xóa lần nào?'
      },
      {
        press: 'Chỉ lần này',
        reply:
          'Đã xóa lịch "Học tiếng Anh" (20:00 - 21:00, [buổi đầu]). Các lần khác vẫn giữ nguyên.'
      }
    ],
    calendar: [
      CALL,
      FORM_15,
      MEETING,
      ADVISOR,
      MEETING_COPY,
      DINNER,
      '20:00 - 21:00 Học tiếng Anh, còn 9 buổi vào Thứ Hai, Thứ Tư và Thứ Sáu'
    ]
  },
  {
    title: 'Trò chuyện',
    shows:
      'Chào hỏi, hỏi trợ lý làm được gì và cảm ơn đều có câu trả lời, không bị coi là lệnh đặt lịch.',
    steps: [
      {
        say: 'Xin chào',
        reply: 'Chào bạn! Bạn muốn xem, tạo hay đổi lịch gì không?',
        orElse: ['Xin chào! Hôm nay tôi giúp gì được cho lịch của bạn?']
      },
      { say: 'Bạn làm được gì?', reply: 'Tôi giúp bạn quản lý lịch bằng giọng nói hoặc gõ chữ.' },
      {
        say: 'Cảm ơn bạn',
        reply: 'Không có gì! Bạn cần gì thêm cứ nói nhé.',
        orElse: ['Rất vui được giúp bạn!', 'Không có chi, bạn cần gì cứ gọi tôi.']
      }
    ],
    calendar: [
      CALL,
      FORM_15,
      MEETING,
      ADVISOR,
      MEETING_COPY,
      DINNER,
      '20:00 - 21:00 Học tiếng Anh, còn 9 buổi vào Thứ Hai, Thứ Tư và Thứ Sáu'
    ]
  },
  {
    title: 'Tiếng Anh',
    shows: 'Cùng trợ lý đó bằng tiếng Anh, kể cả câu sửa rất ngắn "make it 5".',
    language: 'en',
    steps: [
      {
        say: 'Schedule a team sync tomorrow at 4pm for 45 minutes',
        reply: 'Scheduled "Team sync" (16:00 - 16:45 on [ngày mai]).'
      },
      {
        say: 'make it 5',
        reply: 'Change "Team sync" (16:00 - 16:45 on [ngày mai]) to 17:00 - 17:45 on [ngày mai]?'
      },
      { say: 'yes', reply: 'Updated "Team sync" (17:00 - 17:45 on [ngày mai]).' },
      {
        say: 'remind me 10 minutes before the team sync',
        reply: 'Update "Team sync" (17:00 - 17:45 on [ngày mai]): notification 10 minutes before?'
      },
      {
        say: 'yes',
        reply: 'Updated "Team sync" (17:00 - 17:45 on [ngày mai]): notification 10 minutes before.'
      },
      { say: 'what do I have tomorrow?', reply: 'You have 4 events on [ngày mai]:' }
    ],
    calendar: [
      CALL,
      FORM_15,
      SYNC,
      MEETING,
      ADVISOR,
      MEETING_COPY,
      DINNER,
      '20:00 - 21:00 Học tiếng Anh, còn 9 buổi vào Thứ Hai, Thứ Tư và Thứ Sáu'
    ]
  },
  {
    title: 'Tiếng Trung',
    shows:
      'Và bằng tiếng Trung: đặt ăn với Tiểu Minh lúc 6 giờ tối mai, đổi sang 7 giờ, rồi hỏi lịch ngày mai.',
    language: 'zh',
    steps: [
      {
        say: '明天下午六点安排和小明吃饭',
        reply: '已创建日程“和小明吃饭”（[ngày mai] 18:00 - 19:00）。'
      },
      { say: '改到晚上七点', reply: '日程“和小明吃饭”（[ngày mai] 18:00 - 19:00）' },
      { say: '好的', reply: '日程“和小明吃饭”（[ngày mai] 19:00 - 20:00）' },
      { say: '我明天有什么安排？', reply: '[ngày mai]有 5 个日程：' }
    ],
    calendar: [
      CALL,
      FORM_15,
      SYNC,
      MEETING,
      XIAOMING,
      ADVISOR,
      MEETING_COPY,
      DINNER,
      '20:00 - 21:00 Học tiếng Anh, còn 9 buổi vào Thứ Hai, Thứ Tư và Thứ Sáu'
    ]
  }
]
