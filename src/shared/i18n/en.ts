import type { EventRepeat, ReminderUnit, Weekday, WeekOfMonth } from '../backend'
import { durationText } from './duration'
import type { Messages } from './vi'

const REMINDER_UNITS: Record<ReminderUnit, string> = {
  minutes: 'minutes',
  hours: 'hours',
  days: 'days',
  weeks: 'weeks'
}

/** "1 hour", "2 hours". */
const unitsOf = (amount: number, unit: ReminderUnit): string =>
  `${amount} ${amount === 1 ? REMINDER_UNITS[unit].slice(0, -1) : REMINDER_UNITS[unit]}`

const REPEAT_UNITS: Record<EventRepeat, string> = {
  daily: 'day',
  weekly: 'week',
  monthly: 'month',
  yearly: 'year'
}

const LONG_WEEKDAYS: Record<Weekday, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday'
}

const WEEKS_OF_MONTH: Record<WeekOfMonth, string> = {
  1: 'first',
  2: 'second',
  3: 'third',
  4: 'fourth',
  [-1]: 'last'
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const en: Messages = {
  locale: 'en-GB',
  voiceLocale: 'en-US',
  date: (y, m, d) => `${d} ${MONTHS[Number(m) - 1] ?? m} ${y}`,
  duration: (seconds) =>
    durationText(seconds, {
      hour: (n) => (n === 1 ? '1 hour' : `${n} hours`),
      minute: (n) => (n === 1 ? '1 minute' : `${n} minutes`),
      second: (n) => (n === 1 ? '1 second' : `${n} seconds`)
    }),
  app: {
    name: 'Voice Calendar Agent',
    signInFailed: (reason) => `Could not sign in: ${reason}`,
    signedInGoogle: (email) =>
      `Signed in as ${email}. Commands work directly on your Google Calendar.`,
    signedInLocal: 'Signed in. You are using the built-in calendar.',
    signedOut: 'Signed out.',
    signedOutEverywhere: 'Signed out on every device.',
    accountDeleted: 'The account and all its data have been deleted.',
    signOutFailed: (reason) => `Could not sign out: ${reason}`,
    googleDisconnected: 'Google is disconnected. You are using the built-in calendar.',
    googleDisconnectFailed: (reason) => `Could not disconnect Google: ${reason}`,
    sendFailed: (reason) => `Your request could not be sent: ${reason}`,
    failed: (reason) => `Something went wrong: ${reason}`,
    settings: 'Settings',
    close: 'Close panel'
  },
  header: {
    unreachable: 'Cannot reach the server',
    signingIn: 'Signing in in your browser',
    connecting: 'Connecting to the server',
    server: (url) => `Server: ${url}`,
    tools: 'Tools',
    conversations: 'List of conversations',
    conversationsShort: 'Conversations',
    help: 'Help',
    settings: 'Settings',
    toLight: 'Switch to the light theme',
    toDark: 'Switch to the dark theme',
    lightTheme: 'Light theme',
    darkTheme: 'Dark theme',
    light: 'Light',
    dark: 'Dark',
    cancel: 'Cancel',
    signInGoogle: 'Sign in with Google',
    signInGoogleHint: 'Opens your browser to sign in with Google',
    signInDev: 'Test sign-in',
    signInDevHint: 'Uses the configured test account',
    signedIn: 'Signed in',
    signOut: 'Sign out',
    signOutHint: 'Sign out of this account',
    googleCalendar: 'Google Calendar',
    localCalendar: 'Built-in calendar',
    reconnectGoogle: 'Reconnect Google',
    reconnectGoogleHint: 'Google access was lost, sign in again',
    disconnectGoogle: 'Disconnect Google',
    disconnectGoogleHint: 'Revokes Google access and uses the built-in calendar',
    connectGoogle: 'Connect Google',
    connectGoogleHint: 'Sign in with Google to use Google Calendar',
    timeZone: 'Time zone of the calendar'
  },
  chat: {
    label: 'Conversation',
    emptyTitle: 'What would you like to schedule?',
    emptyText: 'Say or type a sentence, such as “What do I have tomorrow?”',
    llmTitle: 'What can I help you with today?',
    llmText:
      'Ask a question, have something written, translated, worked out or planned, or say what to schedule.',
    signedOutTitle: 'Start with your calendar',
    signedOutText:
      'Sign in to see your calendar, book appointments or find free time with your voice.',
    you: 'You',
    assistant: 'Assistant',
    working: 'The assistant is working on it…',
    confirm: 'Confirm',
    cancel: 'Cancel',
    needsConfirm: 'Waiting for you to confirm',
    needsAnswer: 'Waiting for your answer',
    copy: 'Copy',
    copyCode: 'Copy code',
    copied: 'Copied',
    copyFailed: 'Could not copy'
  },
  choices: {
    pickOne: 'Pick an event',
    pickSeveral: 'Pick one or more events',
    pickTime: 'Pick a time',
    pickValue: 'Pick an answer',
    otherTime: 'Another time',
    useTime: 'Use this time',
    selectAll: 'Select all',
    clear: 'Clear',
    remove: (n) =>
      n > 0 ? `Delete ${n} selected event${n === 1 ? '' : 's'}` : 'Select events to delete',
    pick: (n) =>
      n > 0 ? `Choose ${n} selected event${n === 1 ? '' : 's'}` : 'Select events to choose',
    number: (numbers, label) => `Number ${numbers}${label === undefined ? '' : `: ${label}`}`
  },
  event: {
    untitled: 'Event',
    allDay: 'All day',
    location: 'Location',
    notes: 'Notes',
    openInGoogle: 'Open in Google Calendar',
    reminder: 'Notification',
    repeat: 'Repeat',
    tag: 'Tag',
    busy: 'Busy',
    free: 'Free',
    now: 'Happening now',
    over: 'Over',
    edit: 'Edit details',
    editNamed: (title) => `Edit the details of ${title}`,
    before: (amount, unit) => `${unitsOf(amount, unit)} before`,
    atStart: 'At the start',
    noReminder: 'No notification',
    startsIn: (amount, unit) => `Starts in ${unitsOf(amount, unit)}`,
    startsNow: 'Starting now',
    startsAt: (time, weekday, day, month) =>
      `${time}, ${weekday} ${day} ${MONTHS[Number(month) - 1] ?? month}`,
    units: REMINDER_UNITS,
    repeats: {
      daily: 'Daily',
      weekly: 'Weekly',
      monthly: 'Monthly',
      yearly: 'Yearly',
      workdays: 'Weekdays (Mon to Fri)',
      custom: 'Repeats'
    },
    repeatEvery: (interval, unit) => `Every ${interval} ${REPEAT_UNITS[unit]}s`,
    repeatOn: (repeat, days) => `${repeat} on ${days}`,
    repeatUntil: (repeat, date) => `${repeat}, until ${date}`,
    repeatTimes: (repeat, count) => `${repeat}, ${count === 1 ? 'once' : `${count} times`}`,
    weekdays: {
      mon: 'Mon',
      tue: 'Tue',
      wed: 'Wed',
      thu: 'Thu',
      fri: 'Fri',
      sat: 'Sat',
      sun: 'Sun'
    },
    longWeekdays: LONG_WEEKDAYS,
    weekdayOfMonth: (weekday, week) => `the ${WEEKS_OF_MONTH[week]} ${LONG_WEEKDAYS[weekday]}`,
    emailAt: (when) => `Email ${when}`,
    visibilities: { public: 'Public', private: 'Private' },
    guests: 'Guests',
    moreGuests: (n) => `and ${n} more`,
    answers: { yes: 'Going', no: 'Not going', maybe: 'Maybe', none: 'No answer yet' },
    myAnswers: {
      yes: 'You are going',
      no: 'You are not going',
      maybe: 'You might go',
      none: 'You have not answered yet'
    },
    joinMeet: 'Join Google Meet',
    joinCall: 'Join the video call',
    colors: {
      tomato: 'Red',
      flamingo: 'Pink',
      tangerine: 'Orange',
      banana: 'Yellow',
      sage: 'Light green',
      basil: 'Green',
      peacock: 'Light blue',
      blueberry: 'Blue',
      lavender: 'Lavender',
      grape: 'Purple',
      graphite: 'Grey'
    }
  },
  editor: {
    title: 'Event details',
    name: 'Title',
    nameRequired: 'Give the event a title.',
    times: {
      start: 'Start',
      startDate: 'Start date',
      startTime: 'Start time',
      end: 'End',
      endDate: 'End date',
      endTime: 'End time',
      missing: 'Enter a date and a time.',
      order: 'The event has to end after it starts.',
      day: 'With this repeat, several occurrences can only move to another time, not to another day.'
    },
    place: 'Location',
    placeHint: 'Add a location',
    reminders: 'Notifications',
    reminderModes: {
      default: "The calendar's default",
      custom: 'Custom',
      none: 'None'
    },
    reminderAmount: (n) => `Notification ${n}: how long before`,
    reminderUnit: (n) => `Notification ${n}: unit`,
    beforeStart: 'before the start',
    reminderWay: (n) => `Notification ${n}: how`,
    reminderWays: { popup: 'Notification', email: 'Email' },
    addReminder: 'Add a notification',
    removeReminder: (n) => `Remove notification ${n}`,
    reminderRange: 'A notification can be at most 4 weeks before the start.',
    repeat: 'Repeat',
    repeatNone: 'Does not repeat',
    repeatCustom: 'Custom rule',
    repeatCustomHint: 'This event repeats by a custom rule. Change it in Google Calendar.',
    rule: {
      own: 'Custom…',
      every: 'Repeat every',
      unit: 'Days, weeks, months or years',
      units: {
        one: REPEAT_UNITS,
        many: { daily: 'days', weekly: 'weeks', monthly: 'months', yearly: 'years' }
      },
      days: 'On these days',
      inMonth: 'Day of the month',
      onDate: (day) => `On day ${day}`,
      onWeekday: (weekday) => `On ${weekday}`,
      end: 'Ends',
      ends: { never: 'Never', until: 'On a date', count: 'After' },
      until: 'Last day',
      count: 'Number of times',
      times: 'times',
      first: (day) => `The first one is on ${day}.`,
      range: (max) => `Enter a number from 1 to ${max}.`,
      untilRange: 'Choose a day that is not before the start.'
    },
    scopes: {
      label: 'Apply changes to',
      occurrence: 'Only this one',
      following: 'This and later ones',
      series: 'All occurrences',
      fixed: 'The repeat cannot be changed for one occurrence alone.',
      whole: 'Changes apply to all occurrences of this event.'
    },
    tag: 'Colour tag',
    tagDefault: "The calendar's colour",
    showAs: 'Show as',
    visibility: 'Visibility',
    visibilityDefault: "The calendar's default",
    meet: {
      label: 'Video call',
      add: 'Add Google Meet',
      pending: 'The link is made when you save.',
      remove: 'Remove the video call'
    },
    guests: {
      label: 'Guests',
      hint: 'Type an email and press Enter',
      remove: (name) => `Remove ${name}`,
      organizer: 'Organiser',
      count: (n) => (n === 1 ? '1 guest' : `${n} guests`),
      notify: 'Email the guests about this',
      invalid: 'This is not an email address. For example: name@example.com',
      tooMany: (max) => `You can invite at most ${max} people at a time.`
    },
    answer: 'Are you going?',
    answers: { yes: 'Yes', no: 'No', maybe: 'Maybe' },
    description: 'Description',
    descriptionHint: 'Add a description',
    save: 'Save changes',
    saving: 'Saving…',
    cancel: 'Cancel',
    failed: (reason) => `Could not save: ${reason}`
  },
  agenda: {
    title: 'Your calendar',
    groups: { thisWeek: 'This week', thisMonth: 'This month', later: 'Later' },
    recent: 'Recently',
    loading: 'Loading your calendar…',
    empty: 'Nothing coming up.',
    failed: 'Could not load your calendar.',
    retry: 'Try again',
    today: 'Today',
    tomorrow: 'Tomorrow',
    yesterday: 'Yesterday',
    open: (title) => `See and edit the details of ${title}`,
    count: (n) =>
      n === 0 ? 'Nothing coming up' : n === 1 ? '1 event coming up' : `${n} events coming up`
  },
  intents: {
    LIST_EVENTS: 'View events',
    CREATE_EVENT: 'New event',
    UPDATE_EVENT: 'Edit event',
    DELETE_EVENT: 'Delete event',
    CHECK_AVAILABILITY: 'Check free time',
    SHOW_EVENT: 'Show event',
    CONFIRM_ACTION: 'Confirmed',
    REJECT_ACTION: 'Cancelled',
    CHAT: 'Chat',
    UNKNOWN: 'Not understood',
    ERROR: 'Error'
  },
  input: {
    label: 'Command',
    placeholder: 'Ask about your calendar or add an event…',
    llmPlaceholder: 'Ask anything, or add an event…',
    signedOutPlaceholder: 'Sign in to start…',
    send: 'Send',
    sending: 'Sending…',
    enterHint: 'to send',
    newLineHint: 'for a new line'
  },
  samples: {
    title: 'Try saying',
    fill: (text) => `Fill in: ${text}`,
    items: [
      'What do I have tomorrow?',
      'Schedule a team meeting at 9 am tomorrow',
      'When am I free on Friday afternoon?',
      "Move tomorrow's team meeting to 10 am"
    ],
    llmItems: [
      'What do I have tomorrow?',
      'Plan two weeks of TOEIC practice, an hour every evening',
      'Write an email asking for this Friday off',
      'Translate into Chinese: See you next week',
      'Schedule a team meeting at 9 am tomorrow'
    ]
  },
  mic: {
    start: 'Start listening',
    stop: 'Stop listening',
    opening: 'Opening…',
    signInFirst: 'Sign in first',
    denied: 'The app may not use the microphone. Allow microphone access in your device settings.',
    missing: 'No microphone found. Connect one and try again.',
    busy: 'Another app is using the microphone.',
    failed: 'The microphone could not be started.',
    unsupported: 'This device cannot record audio.'
  },
  wake: {
    call: (phrase) => `Say “${phrase}”`,
    micStaysOn: 'The microphone stays on while waiting',
    localOnly: 'Listens on this computer only until you call',
    notInstalled: 'The on-device speech model is not installed (pnpm stt:model)'
  },
  voice: {
    title: 'Voice',
    status: 'Voice status',
    level: 'Sound level',
    states: {
      idle: ['Microphone ready', 'Press the microphone to give a spoken command'],
      initializing: ['Starting…', 'Getting voice detection ready'],
      listening: ['Listening', 'No speech yet'],
      speaking: ['Recording', 'Speech detected'],
      'speech-ended': ['Recorded', 'Ready for the next command'],
      transcribing: ['Recognizing…', 'Turning speech into text'],
      processing: ['Working…', 'Updating your calendar'],
      'speaking-assistant': [
        'Assistant is speaking',
        'The microphone pauses so it does not hear itself'
      ],
      success: ['Done', 'The calendar action is complete'],
      error: ['Voice error', 'The action could not be completed'],
      signedOut: ['Not signed in', 'Sign in to give spoken commands']
    },
    asleep: (phrase) => ['Waiting to be called', `Say “${phrase}” to give a command`],
    awake: (idle) => ['Listening', `Goes back to waiting after ${idle} of silence`],
    nothingHeard: 'Nothing was recognized.',
    requestFailed: 'The request could not be completed.',
    recognitionFailed: 'The speech could not be recognized.',
    startFailed: 'Voice detection could not be started.',
    recognizing: 'Recognizing speech…',
    executing: 'Running the command…',
    details: 'Details',
    hideDetails: 'Hide details',
    clear: 'Clear',
    clearHint: 'Clear the spoken command',
    reading: 'Speaking',
    stopReading: 'Stop',
    stopReadingHint: 'Stop reading the reply',
    replay: 'Replay',
    replayHint: 'Hear the reply again',
    latency: 'Time taken by each step',
    steps: {
      stt: 'Recognition',
      agent: 'Assistant',
      firstSentence: 'First sentence',
      firstAudio: 'First audio',
      tts: 'Speech',
      total: 'Total'
    },
    serverVoice: "Server's default voice",
    noVoice: 'No voice was found on this system.',
    otherVoice: (voice) => `This system has no English voice. Using the default voice: ${voice}.`,
    to: 'to',
    spelled: (text) => text
  },
  conversations: {
    title: 'Conversations',
    start: 'New conversation',
    periods: {
      today: 'Today',
      yesterday: 'Yesterday',
      week: 'Previous 7 days',
      older: 'Older'
    },
    untitled: 'Untitled conversation',
    loading: 'Loading conversations…',
    none: 'No conversations yet.',
    failed: 'The conversations could not be loaded.',
    more: 'Load more conversations',
    retry: 'Try again',
    loadingMessages: 'Loading messages…',
    messagesFailed: 'The earlier messages could not be loaded.',
    gone: 'This conversation no longer exists.',
    remove: (title) => `Delete the conversation “${title}”`,
    removeTitle: 'Delete this conversation?',
    removeText: 'Its messages cannot be recovered. Your calendar is not affected.',
    removeConfirm: 'Delete',
    cancel: 'Cancel'
  },
  tour: {
    label: 'Guided tour',
    start: 'Start',
    later: 'Not now',
    next: 'Next',
    finish: 'Finish',
    skipStep: 'Skip this step',
    close: 'Leave the tour',
    mute: 'Mute the guide',
    unmute: 'Let the guide speak',
    fill: 'Use an example',
    steps: {
      signIn: {
        title: 'Sign in first',
        text: 'Click the button that is lit to sign in. The tour goes on after that.',
        waiting: 'Sign in in the browser that has just opened, then come back here.'
      },
      welcome: {
        title: 'Welcome!',
        text: 'This is your calendar assistant. Say or type what you need, and it adds, changes and looks up events for you. Just follow the light on the screen, it takes about a minute.'
      },
      model: {
        title: 'Choose the AI',
        text: 'First, choose the AI for the assistant. Click Settings, the button that is lit.',
        cloud: (name) =>
          `The assistant uses ${name}, an AI online. You can change it in Settings, under AI.`,
        local: (name) =>
          `The assistant uses ${name}, an AI that runs on this computer. You can change it in Settings, under AI.`,
        noRuntime: (name) =>
          `The assistant has ${name} chosen, but Ollama is not running on this computer, so this AI cannot answer yet. Click Settings, the button that is lit, and under AI open Ollama or choose Cloud.`
      },
      sample: {
        title: 'Ask in one sentence',
        text: 'Ask the assistant in your own words. Click the example that is lit to try it.'
      },
      write: {
        title: 'Ask in one sentence',
        text: 'Type what you need in this field, or use an example, then click Send.'
      },
      send: {
        title: 'Send it',
        text: 'Your sentence is in the input field. Now click Send.',
        waiting: 'The assistant is answering…'
      },
      answer: {
        title: 'The answer is here',
        text: 'The assistant answers in the chat. Whether answers are also read aloud is up to you: see Settings, under Sound.'
      },
      mic: {
        title: 'Talk instead of typing',
        text: 'Now try it with your voice. Click the microphone that is lit.',
        opening: 'Opening the microphone…',
        say: 'The assistant is listening. Say:',
        working: 'The assistant is working on what you said…',
        failed: (reason) => `${reason} Click the microphone to try again, or skip this step.`
      },
      micOff: {
        title: 'Microphone off',
        text: 'The assistant heard you and has answered in the chat. When you are done, click the four dots to turn the microphone off.'
      },
      wake: {
        title: 'Call it without a click',
        text: (phrase) =>
          `Tick this box, and the assistant starts to listen as soon as you say “${phrase}”.`,
        on: (phrase) => `It is on. While the app is open, say “${phrase}” and then what you need.`
      },
      agenda: {
        title: 'Your calendar',
        text: 'Your calendar is here, grouped into this week, this month and later. Recent events are at the end. Click one to see or change it.'
      },
      conversations: {
        title: 'Your conversations',
        text: 'Whenever you need them, press this button to see your earlier conversations. You can open one again and go on with it.'
      },
      settings: {
        title: 'Settings',
        text: 'Colours, backgrounds, voice and microphone can be changed in Settings. To see this tour again, open the tab General. Enjoy!'
      }
    }
  },
  help: {
    title: 'Help',
    about:
      'Choose a guide: the app lights up what to click and takes you through it step by step, on your real calendar. Press Esc to leave at any time.',
    sections: {
      start: 'Getting started',
      calendar: 'Making and checking events',
      voice: 'Voice',
      chats: 'Conversations',
      settings: 'Settings',
      advanced: 'Advanced'
    },
    practice: {
      send: 'The sentence is in the box. Click Send or press Enter.',
      waiting: 'The assistant is answering…',
      choose: 'The assistant asks you to pick one. Click the right one in its answer.',
      confirmTitle: 'Confirm',
      confirm:
        'The assistant reads it back and waits for your OK before it saves it. Click Confirm, or say “yes”.',
      failed: 'That did not work this time. Try again, or click “Skip this step”.',
      more: 'The assistant needs one more detail. Answer its question.'
    },
    guides: {
      tour: {
        name: 'Tour for new users',
        about: 'A one-minute walk through the main parts of the app.'
      },
      model: {
        name: 'Choose the assistant’s AI',
        about: 'Cloud with a free API key, or Local, right on this computer.'
      },
      create: {
        name: 'An event in one sentence',
        about: 'One sentence with what, when, where, a reminder and a colour.',
        steps: {
          say: {
            title: 'Say it all in one sentence',
            text: 'Say or type one sentence as you would to a person: what, when, where, how long before to remind you, which colour. Try the example.',
            example:
              'Schedule a project meeting tomorrow at 3pm at the library, remind me 30 minutes before, color it red'
          },
          answer: {
            title: 'Each part in its place',
            text: 'The assistant picks out the title, time, place, reminder and colour, and puts the event in your calendar. If you spoke, it reads it back first and waits for your “yes”.'
          },
          agenda: {
            title: 'The new event is here',
            text: 'The event shows under “Your calendar”. It is a real one: when you no longer need it, say “Delete the project meeting”.'
          }
        }
      },
      missingTime: {
        name: 'Booking without a time',
        about: 'The assistant does not guess: it asks you, and offers free times.',
        steps: {
          say: {
            title: 'An event without a time',
            text: 'Try to make an event without saying when.',
            example: 'Book a dentist appointment the day after tomorrow'
          },
          choose: {
            title: 'Pick a time',
            text: 'The assistant asks when and offers the free times. Click one. Next time you can also say or type it, such as “9am”.'
          },
          answer: {
            title: 'Done',
            text: 'The event is booked at the time you picked. The assistant reads times from what is planned: “dinner at 7” means 7 in the evening.'
          }
        }
      },
      ask: {
        name: 'Your events and free time',
        about: 'Ask what is on tomorrow, or when you are free.',
        steps: {
          day: {
            title: 'The events of a day',
            text: 'Ask the assistant as you would ask a secretary.',
            example: 'What do I have tomorrow?'
          },
          dayAnswer: {
            title: 'The list of events',
            text: 'The assistant lists that day’s events by time. You can also ask “What is my first event tomorrow?”.'
          },
          free: {
            title: 'Ask if you are free',
            text: 'Now ask if you are free at a certain time.',
            example: 'Am I free tomorrow at 3pm?'
          },
          freeAnswer: {
            title: 'Free or busy',
            text: 'The assistant says you are free, or which event you have then. You can ask about a whole morning too: “Am I free on Friday morning?”'
          }
        }
      },
      change: {
        name: 'Move, change your mind, delete',
        about:
          'Refer to the event you just made in a few words; the assistant checks with you before changing it.',
        steps: {
          create: {
            title: 'An event to practise on',
            text: 'First make an event to move and delete.',
            example: 'Schedule coffee with Nam the day after tomorrow at 8am'
          },
          move: {
            title: 'Move it in a few words',
            text: 'No need to name it again: the assistant knows which event you mean.',
            example: 'make it 10'
          },
          confirmMove: {
            title: 'Confirm',
            text: 'The assistant reads the change back and waits for you. Click Confirm, or say “yes”. Using the microphone? You can say another time instead, such as “no, 11am”.'
          },
          remove: {
            title: 'Changed your mind',
            text: 'Now cancel this event.',
            example: 'cancel it'
          },
          confirmRemove: {
            title: 'Deleting safely',
            text: 'The assistant always asks before deleting. Click Confirm to delete it, or Cancel to keep it.'
          },
          done: {
            title: 'Done',
            text: 'Your calendar is as it was. When several events have the same name, the assistant asks which one you mean.'
          }
        }
      },
      details: {
        name: 'See and edit the details',
        about: 'Change the title, time, place, notes, colour, reminders by hand.',
        steps: {
          open: {
            title: 'Click an event',
            text: 'Click an event in “Your calendar”. Its details open: change the title, time, place, notes, colour, reminders, repeats or guests, then click Save changes. No events yet? Do “An event in one sentence” first.'
          }
        }
      },
      speak: {
        name: 'Speak instead of typing',
        about: 'Click the microphone, speak, then switch it off.'
      },
      wake: {
        name: 'Call the assistant hands-free',
        about: 'Turn on the wake phrase, then just say it and the assistant listens.'
      },
      reader: {
        name: 'Choose the voice',
        about: 'Piper (built in) or a Gemini voice with your own key; plus speed and speaker.',
        steps: {
          open: {
            title: 'Settings, Sound',
            text: 'Click Settings, the button that is lit. The Sound tab opens: choose the speech engine, Piper or Gemini, a voice, the speed and the speaker, then click Listen.'
          }
        }
      },
      microphone: {
        name: 'Choose and test the microphone',
        about: 'Pick a microphone and noise filter, and check that the app hears you.',
        steps: {
          open: {
            title: 'Settings, Microphone',
            text: 'Click Settings, the button that is lit. The Microphone tab opens: choose one, then click Test the microphone and speak to see the level move.'
          }
        }
      },
      conversations: {
        name: 'Go back to a conversation',
        about: 'See your earlier conversations and carry on.',
        steps: {
          open: {
            title: 'Click Conversations',
            text: 'Click the button that is lit. The panel lists your earlier conversations, each with a title and a date. Click one to open it and carry on, or click New conversation.'
          }
        }
      },
      google: {
        name: 'Connect Google Calendar',
        about: 'Let the assistant read and write your Google Calendar.',
        steps: {
          open: {
            title: 'Settings, Calendar',
            text: 'Click Settings, the button that is lit. The Calendar tab opens: click Connect Google and agree in the browser. Here you also set the time zone and how long events last by default.'
          }
        }
      },
      language: {
        name: 'Change the language',
        about: 'Vietnamese, English or Chinese.',
        steps: {
          open: {
            title: 'Settings, General',
            text: 'Click Settings, the button that is lit. The General tab opens: choose the language. The app, the wake phrase, the answers and the voice all switch to it.'
          }
        }
      },
      appearance: {
        name: 'Change the look',
        about: 'Light or dark, colours, background, text size.',
        steps: {
          open: {
            title: 'Settings, Appearance',
            text: 'Click Settings, the button that is lit. The Appearance tab opens: choose light or dark, a theme colour, a background, how see-through the boxes are and the text size.'
          }
        }
      },
      feedback: {
        name: 'Ideas and bugs',
        about: 'Send an idea or a bug report to the team.',
        steps: {
          open: {
            title: 'Settings, Feedback',
            text: 'Click Settings, the button that is lit. The Feedback & bugs tab opens: write what you want to tell us, then click Send.'
          }
        }
      },
      many: {
        name: 'One sentence, several events',
        about: 'Two times in one sentence make two events; then change both at once.',
        steps: {
          say: {
            title: 'Two times in one sentence',
            text: 'Say two times in the same sentence.',
            example: 'Add a bank visit tomorrow at 10am and 3pm'
          },
          answer: {
            title: 'Two events',
            text: 'The assistant makes two events, one for each time.'
          },
          both: {
            title: 'Change both',
            text: 'Now say “both”: the assistant knows it means the two events just made.',
            example: 'remind me 15 minutes before both'
          },
          bothAnswer: {
            title: 'Both changed',
            text: 'Both events now remind you 15 minutes before. When you no longer need them, say “Delete the bank visit” and choose both.'
          }
        }
      },
      repeat: {
        name: 'Repeating events',
        about: 'Weekly events, a set number of times, changing one or all.',
        steps: {
          say: {
            title: 'A weekly event',
            text: 'Say the days of the week and the time.',
            example: 'Schedule English class every Monday, Wednesday and Friday at 7pm'
          },
          limit: {
            title: 'Only 10 times',
            text: 'Now have it repeat 10 times only.',
            example: 'set English class to repeat 10 times'
          },
          confirm: {
            title: 'Confirm',
            text: 'Click Confirm, or say “yes”.'
          },
          done: {
            title: 'One or all',
            text: 'When you change or delete a repeating event, the assistant asks: this one or all of them? When you no longer need it, say “Delete English class”.'
          }
        }
      },
      complete: {
        name: 'A complete event, bit by bit',
        about:
          'Make the event first, then add the place, colour, reminder and notes; the assistant puts it all into one event.',
        steps: {
          create: {
            title: 'Start with what and when',
            text: 'No need to say it all at once. Start with what, when and a note.',
            example: 'Schedule a call with the client tomorrow at 11am, note: prepare the quote'
          },
          place: {
            title: 'Add the place and colour',
            text: 'Now add the place and a colour to that event.',
            example: 'change the location to meeting room A and make it green'
          },
          confirmPlace: {
            title: 'Confirm',
            text: 'The assistant reads the changes back. Click Confirm, or say “yes”.'
          },
          remind: {
            title: 'Add a reminder',
            text: 'Now add a notification before the call.',
            example: 'remind me 15 minutes before the call with the client'
          },
          confirmRemind: {
            title: 'Confirm',
            text: 'Click Confirm, or say “yes”.'
          },
          note: {
            title: 'Add a note in your own words',
            text: 'Long or roundabout is fine: the assistant finds the event and adds your note after the earlier ones, without replacing them.',
            example:
              'for the call with the client tomorrow, add to the description that I need to bring my phone'
          },
          confirmNote: {
            title: 'Confirm',
            text: 'Click Confirm, or say “yes”.'
          },
          look: {
            title: 'A complete event',
            text: 'The event now has its time, place, colour, reminder and two notes. Click it in “Your calendar” to see it. With Google Calendar you can add guests and Google Meet too, such as “invite lan@example.com to the call with the client”.'
          }
        }
      }
    }
  },
  settings: {
    loading: 'Loading settings…',
    loadFailed:
      'The account settings could not be loaded. The settings of this computer still work.',
    reload: 'Load again',
    saving: 'Saving…',
    saved: 'Saved.',
    cancel: 'Cancel',
    working: 'Working…',
    tabList: 'Groups of settings',
    tabs: {
      general: 'General',
      appearance: 'Appearance',
      speech: 'Sound',
      microphone: 'Microphone',
      ai: 'AI',
      calendar: 'Calendar',
      account: 'Account',
      feedback: 'Feedback & bugs',
      about: 'About'
    },
    systemDevice: 'System default',
    device: (n: number): string => `Device ${n}`,
    deviceMissing: 'Chosen device',
    deviceMissingHint: 'The chosen device is no longer connected, so the default one is used.',
    general: {
      language: 'Language',
      languageHint:
        'The assistant listens, answers and speaks in this language only. The app changes with it.',
      window: 'Window',
      alwaysOnTop: 'Always on top',
      alwaysOnTopHint: 'Other windows do not cover the assistant.',
      help: 'Help',
      tour: 'Guided tour',
      tourHint: 'Go through the first steps again, as when the app was opened for the first time.',
      tourRun: 'Start the tour'
    },
    appearance: {
      sample: {
        question: 'What do I have tomorrow?',
        answer: 'Tomorrow you have a team meeting at 9.',
        button: 'See details'
      },
      colours: 'Colors',
      theme: 'Mode',
      themes: { system: 'System', light: 'Light', dark: 'Dark' },
      palette: 'Theme color',
      palettes: {
        jade: 'Jade',
        leaf: 'Leaf',
        ocean: 'Ocean',
        indigo: 'Indigo',
        lavender: 'Lavender',
        rose: 'Rose',
        honey: 'Honey',
        stone: 'Stone',
        picture: 'From background',
        own: 'Your own'
      },
      hue: 'Hue',
      backdrop: 'Background',
      picture: 'Picture',
      backdrops: {
        none: 'None',
        silk: 'Silk',
        hills: 'Hills',
        sea: 'Evening sea',
        sky: 'Sky',
        leaves: 'Leaves',
        aurora: 'Aurora',
        own: 'Your picture'
      },
      pick: 'Choose a picture…',
      pickAnother: 'Choose another…',
      removePicture: 'Delete picture',
      pictureHint: 'Your picture stays on this computer.',
      pictureSet: 'Your picture is the background now.',
      pictureRemoved: 'Picture deleted.',
      pictureProblems: {
        unreadable: 'This file cannot be opened. Choose a JPG, PNG or WebP picture.',
        tooLarge: 'This picture is too large. Choose one under 40 MB.',
        notKept: 'The picture could not be saved on this computer.'
      },
      blur: 'Blur',
      strength: 'Strength',
      boxGlass: 'See-through boxes',
      messageGlass: 'See-through messages',
      glassHint: 'Above 60% the picture shows more clearly, but text can be harder to read.',
      display: 'Display',
      textSize: 'Text size',
      textSizes: { 90: 'Small', 100: 'Normal', 115: 'Large', 130: 'Very large' },
      animations: 'Animations',
      reset: 'Original look',
      resetHint: 'Your picture is kept, so you can choose it again.',
      resetRun: 'Restore',
      resetDone: 'Restored.'
    },
    speech: {
      answers: 'Answers',
      speak: 'Read answers aloud',
      speakModes: {
        always: 'Always',
        voice: 'Only when I speak',
        never: 'Never'
      },
      voiceTitle: 'Voice and sound',
      engine: {
        label: 'Speech engine',
        names: { piper: 'Piper', gemini: 'Gemini' },
        about: { piper: 'Built in, free', gemini: 'Uses your API key' },
        toGoogle:
          'What is read aloud is sent to Google and counts towards the quota of the Gemini key.',
        noKey: 'Needs a Gemini API key. Add one in the AI tab.',
        addKey: 'Open the AI tab',
        off: 'This server has not turned on the voices of Gemini.',
        noPiper: 'The server has no Piper voice installed.',
        chosenNoKey: 'Gemini is chosen but there is no key, so Piper reads for now.',
        spokeBy: (engine: string): string => `Read by ${engine}.`
      },
      fallback: {
        'no-key': 'Piper read instead of Gemini: there is no Gemini API key.',
        quota: 'Piper read instead of Gemini: the Gemini key has run out of quota.',
        refused: 'Piper read instead of Gemini: Google did not accept the Gemini key.',
        unavailable: 'Piper read instead of Gemini: Gemini could not read it.'
      },
      voice: 'Voice',
      defaultVoice: 'Default voice (Piper)',
      savedVoice: (id: string): string => `Saved voice: ${id}`,
      voicesLoading: 'Loading the voices…',
      voicesFailed: 'The voices could not be loaded.',
      voicesNone: 'There are no voices to choose from.',
      voiceMissing: 'The saved voice is not in the current list.',
      voicesReload: 'Load the voices again',
      rate: 'Speed',
      volume: 'Volume',
      speaker: 'Speaker',
      speakerHint: 'A voice of the system always plays on the default speaker.',
      preview: 'Listen',
      previewHint: 'Plays a sample with the voice, speed, volume and speaker chosen here.',
      stopPreview: 'Stop',
      sample: 'Hello, this is the voice I will use to read your calendar.',
      otherVoice: 'The chosen voice cannot speak right now, so the server used another one.',
      systemVoice: 'The server has no voice, so the app uses one of the system.',
      previewFailed: (reason: string): string => `The sample could not be played: ${reason}`,
      sounds: {
        title: 'Sound effects',
        about:
          'Each thing has a sound of its own, so you know it without looking. Press a name to hear it.',
        volume: 'Effects volume',
        groups: {
          answerSounds: 'When the assistant answers',
          touchSounds: 'When you do something',
          chimes: 'When the microphone starts and stops listening'
        },
        listen: (name: string): string => `Listen: ${name}`,
        names: {
          reply: 'Answer',
          created: 'Event created',
          updated: 'Event changed',
          deleted: 'Event deleted',
          question: 'Question for you',
          problem: 'Could not be done',
          sent: 'Message sent',
          tap: 'Button',
          on: 'On',
          off: 'Off',
          cloud: 'Switched to Cloud',
          local: 'Switched to Local',
          listening: 'Listening',
          waiting: 'Not listening'
        }
      }
    },
    microphone: {
      input: 'Recording device',
      device: 'Microphone',
      test: 'Test the microphone',
      testHint: 'Start the test and say something: the level bar must move with your voice.',
      stopTest: 'Stop the test',
      level: 'Microphone level',
      noiseSuppression: 'Reduce background noise',
      autoGain: 'Adjust the loudness of my voice automatically',
      calling: 'Calling the assistant',
      wake: 'Wait for the wake phrase',
      wakeHint:
        'The microphone stays on while waiting. The sound stays on this computer until you say the phrase.',
      wakePhrase: 'Wake phrase',
      wakePhraseHint: (example: string): string =>
        `Each language has its own phrase, “${example}” by default.`,
      wakePhraseSave: 'Save the phrase',
      wakePhraseReset: 'Use the default phrase',
      wakePhraseFailed: 'This phrase could not be checked. Please try again.',
      wakePhraseProblems: {
        'too-short': 'The phrase is too short and easily misheard. Use at least 3 syllables.',
        'too-long': 'The phrase is too long. Use at most 6 words.',
        'wrong-script': 'The phrase must be written in English, with letters only.',
        'unknown-word': 'This computer does not know how to say it. Please choose another word.'
      },
      awake: 'Stop listening after a silence of',
      awakeHint: 'The assistant then waits for the wake phrase again.',
      shortcut: 'System-wide shortcut',
      shortcutHint: 'Starts or stops listening, also while you are in another application.',
      shortcutNone: 'None',
      shortcutTaken: 'Another application uses this shortcut. Please choose another one.'
    },
    ai: {
      guide: {
        title: 'Choose an AI for the assistant',
        about:
          'The assistant needs an AI to understand what you say. Cloud runs online and needs a free key. Local runs on this computer without a key, but the computer has to be strong enough.',
        cloud: {
          title: 'Get a free Gemini API key',
          open: 'Open Google AI Studio',
          steps: {
            open: 'Open the Google AI Studio page.',
            signIn:
              'Sign in with your Google account. On your first visit, accept the terms of Google.',
            create:
              'Click “Create API key” at the top right. If the list already has a key, use that one.',
            copy: 'Click the copy icon next to the key.'
          },
          pictures: {
            open: 'Picture: click the button here and Google AI Studio opens in your browser.',
            signIn: 'Picture: choose your Google account, then accept the terms.',
            create: 'Picture: the Create API key button at the top right of the API Keys page.',
            copy: 'Picture: the copy icon at the end of the row of the key.'
          },
          callout: 'Click here',
          paste: 'Paste the key here',
          pasteHint: (save: string): string => `Paste the key here, then click ${save}`,
          notesTitle: 'Good to know',
          notes: {
            wait: 'A new key may need about a minute before it works. If it is refused, wait a moment and try again.',
            privacy: 'On the free tier, Google may use what you send to improve its products.',
            account:
              'School or work accounts may not be allowed to create keys. Use a personal Gmail account then.'
          }
        }
      },
      engine: {
        title: 'The model that answers you',
        cloud: 'Cloud',
        local: 'Local',
        cloudAbout: 'A large model online',
        localAbout: 'Runs on this computer',
        inUse: 'In use',
        choose: 'Click to use',
        noKey: 'No API key yet',
        noModel: 'Not downloaded',
        downloading: (percent: number): string => `Downloading: ${percent}%`
      },
      title: 'Online LLM (your API key)',
      about:
        'A large model of Gemini, ChatGPT, Claude, OpenRouter or DeepSeek. Besides your calendar, the assistant answers questions, writes, translates, calculates, plans whole series of events and gives your conversations short titles.',
      provider: 'Provider',
      withKey: (provider: string): string => `${provider} · key saved`,
      active: (model: string): string => `On (${model}).`,
      inactive:
        'The LLM is off: the assistant only understands its built-in sentences about the calendar. Add your API key to turn it on.',
      otherActive: (active: string): string => `Using ${active}.`,
      switchTo: (active: string, provider: string): string =>
        `Using ${active}. Add an API key of ${provider} to switch.`,
      rulesOnly: 'This server does not use AI to understand commands.',
      key: (provider: string): string => `${provider} API key`,
      keyPlaceholder: 'Paste the API key here',
      getKey: (provider: string): string => `Get a key from ${provider}`,
      savedKey: (last: string): string => `Saved key: …${last}.`,
      recognized: (provider: string): string =>
        `This is a key of ${provider}, so ${provider} is selected now.`,
      stored: (provider: string): string =>
        `The key is checked with ${provider}, encrypted on the server and never shown again. Messages and answers are sent to ${provider} and count towards the quota of the key; so are the messages of earlier conversations, to give them titles. The LLM does not get what is on your calendar.`,
      geminiVoices:
        'Saving the key does not change the voice. To hear Gemini, choose it in the Sound tab; then what is read aloud is sent to Google too.',
      saveKey: 'Save key',
      replaceKey: 'Replace key',
      checking: 'Checking the key…',
      keySaved: 'The key works and has been saved.',
      keyLoading: 'Reading the state of the keys…',
      keyLoadFailed: 'The state of the keys could not be read.',
      model: 'Model',
      defaultModel: (model: string): string => `${model} (default)`,
      test: 'Does the key still work?',
      testHint: (provider: string): string =>
        `Sends one very short question to ${provider} with the saved key.`,
      testRun: 'Check',
      testing: (provider: string): string => `Asking ${provider}…`,
      results: {
        ok: 'The key works.',
        refused: 'The provider no longer accepts this key. Please replace it with another one.',
        quota:
          'The key has no quota or credit left. Until it does, the assistant only understands its built-in sentences.',
        'no-model': 'This key cannot use the chosen model. Please choose another model.',
        unavailable: 'The provider cannot answer right now. Please try again later.'
      },
      remove: 'Remove the saved key',
      removeHint: 'The LLM stays off until you add another key.',
      removeHintOther: 'The assistant will use another key that you saved.',
      removeKey: 'Remove key',
      keyRemoved: 'The key has been removed.',
      local: {
        title: 'SLM on this computer (local)',
        summary:
          'Choose a small model and download it once. It runs on this computer without an API key, and your messages are not sent to any AI provider. Being small, it is wrong more often than an online LLM when a question is hard; it is fastest on a computer with a graphics card.',
        models: {
          'qwen3.5:2b': 'The lightest, for slower computers. Wrong more often in long sentences.',
          'qwen3.5:4b': 'Recommended: a balance of speed and accuracy.',
          'gemma3:4b': 'The small model by Google.',
          'qwen3.5:9b': 'The largest one here, for a powerful computer.'
        },
        about: (size: string, model: string): string => `${size} · ${model}`,
        noRuntime:
          'The free application that downloads and runs the models below. Install or open Ollama; it is noticed here by itself.',
        getRuntime: 'Get Ollama',
        withRuntime: (size: string): string =>
          `The first time, the app also downloads Ollama (${size}), which runs the models on this computer.`,
        download: 'Download',
        progress: (percent: number, done: string, size: string): string =>
          `Downloading: ${percent}% (${done} of ${size})`,
        progressHint:
          'You can close Settings, the download goes on. The model is turned on when it is done.',
        progressHintOther:
          'You can close Settings, the download goes on. Press Use when it is done to change to this model.',
        cancelDownload: 'Cancel download',
        problems: {
          'disk-full': 'There is not enough room on the disk for the model.',
          outdated:
            'The Ollama on this computer is too old for this model. Please update it and download again.',
          'download-failed':
            'The download did not finish. Download again to continue where it stopped.'
        },
        on: 'Everything you say is read by this model: a few seconds with a graphics card, much longer without. Only answers to a question the assistant is waiting on (such as yes or no) and quick corrections of an event just made (such as “sorry, 4 pm”) are handled at once.',
        memory: {
          loaded: 'In use, and ready in memory.',
          loading: 'In use, being read into memory…',
          empty: 'In use. The model is loaded when you ask something.'
        },
        off: 'Downloaded.',
        use: 'Use',
        useModel: (model: string): string => `Use ${model}`,
        instead:
          'The local model is in use. Choose Cloud under “The model that answers you” to use the online LLM.',
        test: (model: string): string => `Try ${model}`,
        testHint: 'Asks the model one short question on this computer, also while you use Cloud.',
        testRun: 'Try it',
        testing: (model: string): string =>
          `Asking ${model}… The first time takes longer: the model is read into memory.`,
        testOk: (model: string, seconds: string, reply: string): string =>
          `${model} answered after ${seconds} seconds: “${reply}”`,
        testProblems: {
          'no-runtime': 'Ollama does not seem to be running. Please open it and try again.',
          'not-installed': 'The model is not on this computer. Please download it first.',
          'no-answer': 'The model did not answer. Please try again, or restart Ollama.'
        },
        removeHint: (model: string, size: string): string =>
          `Deleting ${model} frees about ${size}. Other applications that use the same Ollama lose this model too.`,
        removeButton: 'Delete model',
        removeFailed: 'The model could not be deleted. Please try again.'
      },
      hardware: {
        checking: 'Checking this computer…',
        failed: 'The hardware of this computer could not be read.',
        machine: (ram: string, cpu: string, gpu: string, disk: string): string =>
          `This computer has RAM: ${ram}, CPU: ${cpu}, ${gpu}, free disk space: ${disk}.`,
        unknown: 'not known',
        threads: (count: string): string => `${count} threads`,
        gpu: (name: string, memory: string): string => `${name} graphics card (${memory})`,
        someGpu: (memory: string): string => `a graphics card (${memory})`,
        gpuMemoryUnknown: 'memory not known',
        gpuShared: 'shares the RAM',
        noGpu: 'no dedicated graphics card',
        gpuUnknown: 'graphics card not known',
        fitFor: 'On this computer:',
        fit: {
          good: 'Good fit',
          slow: 'Runs, but slowly',
          'too-weak': 'Not enough RAM',
          'no-room': 'Not enough disk space',
          unknown: 'Not known'
        },
        fits: 'How well each model suits this computer',
        recommended: 'Best for this computer',
        installed: (model: string): string => `${model} is already on this computer.`,
        inUse: (model: string): string => `${model} is in use.`,
        downloading: (model: string, percent: number): string =>
          `Downloading ${model}: ${percent}%.`,
        tooWeak: 'This computer is not powerful enough to run AI on it. Better use Cloud.',
        useCloud: 'Use Cloud',
        slow: 'This computer has no graphics card strong enough, so the AI runs on the CPU: each answer may take 10 to 20 seconds. Cloud is faster.',
        noRoom: (free: string, need: string): string =>
          `Only ${free} is free on the disk, which is not enough for any model: it takes at least ${need}. Please free up some space.`,
        noRuntime:
          'Ollama, the free program that runs AI on this computer, is not running. Open Ollama, or download and install it if this computer does not have it; this section notices it by itself.'
      }
    },
    calendar: {
      source: 'Calendar in use',
      google: 'Google Calendar',
      googleOn: (email: string): string => `Using the Google Calendar of ${email}.`,
      googleLost: 'Access was lost. Connect again to keep using Google Calendar.',
      googleOff: 'You are using the calendar built into the app.',
      googleUnavailable:
        'Google sign-in is not set up on this server. You are using the calendar built into the app.',
      connect: 'Connect Google',
      reconnect: 'Connect again',
      connecting: 'Please finish signing in in your browser…',
      disconnect: 'Disconnect',
      disconnectText:
        'The app will switch to its own calendar. The events at Google are not deleted.',
      events: 'Events',
      timeZone: 'Time zone of the calendar',
      timeZoneRegions: {
        Asia: 'Asia',
        Europe: 'Europe',
        America: 'Americas',
        Africa: 'Africa',
        Australia: 'Australia',
        Pacific: 'Pacific Ocean',
        Atlantic: 'Atlantic Ocean',
        Indian: 'Indian Ocean',
        Antarctica: 'Antarctica',
        Arctic: 'Arctic',
        Other: 'Other'
      },
      length: 'Default length',
      lengthHint:
        'Used when you do not say how long an event lasts. Calls and coffees get at most 30 minutes.',
      confirmation: 'Ask before changing, deleting, or creating events by voice',
      confirmationOn: 'The assistant waits for your confirmation before it changes the calendar.',
      confirmationOff: 'The assistant changes the calendar at once, without asking.'
    },
    account: {
      profile: 'Signed in as',
      signOut: 'Sign out',
      signOutHint: 'On this computer only.',
      signOutAll: 'Sign out on every device',
      signOutAllHint: 'Other devices have to sign in again within a few minutes.',
      signOutAllText: 'This computer is signed out right away too.',
      signOutAllConfirm: 'Sign out everywhere',
      data: 'Your data',
      export: 'Download your data',
      exportHint:
        'One JSON file with your profile, settings, built-in calendar and conversation history.',
      exportRun: 'Download',
      exported: 'The file has been saved.',
      clear: 'Delete the whole conversation history',
      clearHint: 'The events in the calendar are not deleted.',
      clearText: 'The conversations cannot be restored.',
      clearRun: 'Delete history',
      cleared: 'The conversation history has been deleted.',
      remove: 'Delete the account',
      removeHint:
        'Deletes the account, the built-in calendar, the history and the API key for good.',
      removeText: (email: string): string =>
        `This cannot be undone. Events at Google are not deleted. Type ${email} to confirm.`,
      removeRun: 'Delete for good',
      emailLabel: 'Your email'
    },
    feedback: {
      about: 'Goes to the team, with the email of your account so that they can answer.',
      kind: 'Type',
      kinds: { idea: 'Idea', bug: 'Problem' },
      message: 'Message',
      ask: {
        idea: 'What should the app do, or do differently?',
        bug: 'What did you do, and what did the app do?'
      },
      full: (max: number): string => `That is all ${max} characters; no more fit in.`,
      details: 'Add technical details',
      detailsHint: 'Helps to find the cause. Never contains your chats, events or API keys.',
      reading: 'Reading…',
      version: 'Version',
      system: 'Operating system',
      language: 'Language',
      model: 'AI model',
      noModel: 'none or not known',
      errors: 'Recent errors',
      noErrors: 'none',
      send: 'Send',
      sending: 'Sending…',
      sent: 'Sent. Thank you!',
      copy: 'Copy to send it another way'
    },
    about: {
      app: 'Application',
      version: 'Version',
      server: 'Server',
      connection: 'Connection',
      checking: 'Checking the connection…',
      online: (ms: number): string => `Connected, answered in ${ms} ms.`,
      check: 'Check again',
      localSpeech: 'Hearing the wake phrase on this computer',
      installed: 'Installed for the language in use.',
      reset: 'Reset the settings of this computer',
      resetHint:
        'Puts appearance, speech, microphone, wake phrase and shortcut of this computer back to the start. Account settings stay.',
      resetText: 'The current choices and the background picture you added will be lost.',
      resetRun: 'Reset',
      resetDone: 'The settings have been reset.'
    }
  },
  errors: {
    UNAUTHORIZED: 'Your session has expired. Please sign in again.',
    INVALID_GRANT: 'Your session has expired. Please sign in again.',
    GOOGLE_REAUTH_REQUIRED: 'Access to Google Calendar was lost. Please reconnect Google.',
    GOOGLE_NOT_CONFIGURED: 'Google sign-in is not set up on the server.',
    RATE_LIMITED: 'Too many requests. Try again in a few seconds.',
    STT_UNAVAILABLE: 'Speech recognition is not enabled on the server.',
    TTS_UNAVAILABLE: 'Spoken replies are not enabled on the server.',
    INVALID_API_KEY:
      'This key is not valid. Check that the right provider is selected, then copy the key again.',
    GEMINI_KEY_REQUIRED: 'This needs your own Gemini API key. Add it in Settings.',
    LLM_KEY_REQUIRED: 'There is no key of this provider yet. Add it in Settings.',
    UPSTREAM_ERROR: 'An external service is failing. Try again later.',
    SERVICE_UNAVAILABLE: 'The server is busy. Try again later.',
    PAYLOAD_TOO_LARGE: 'This is too long.',
    UNSUPPORTED_MEDIA_TYPE: 'This audio format is not supported.',
    VALIDATION_ERROR: 'The data sent is not valid.',
    NOT_FOUND: 'Not found.',
    FORBIDDEN: 'You are not allowed to do this.',
    CONFLICT: 'The data was just changed somewhere else. Try again.',
    INTERNAL_ERROR: 'The server had a problem. Try again later.',
    BACKEND_UNREACHABLE: 'Cannot reach the server. Check the connection and try again.',
    TIMEOUT: 'The server took too long to answer. Try again.',
    SIGN_IN_TIMEOUT: 'Signing in in the browser took too long.',
    SIGN_IN_CANCELLED: 'Sign-in was cancelled.',
    DEV_LOGIN_UNAVAILABLE: 'Test sign-in is not enabled on the server.',
    access_denied: 'You declined the Google permission.',
    unverified_email: 'This Google email is not verified.',
    account_conflict: 'This email belongs to a different Google account.',
    temporarily_unavailable: 'Sign-in is temporarily unavailable.',
    server_error: 'Sign-in failed because of a server problem.'
  },
  model: {
    cloud: 'Cloud',
    local: 'Local',
    off: 'AI is off',
    loading: 'loading…',
    noRuntime: 'Ollama is not running',
    usesCloud: (name: string): string => `Using the cloud model ${name}`,
    usesLocal: (name: string): string => `Using the local model ${name} on this computer`,
    usesNone: 'The assistant only understands its built-in sentences about the calendar',
    change: 'Click to change the model.',
    toCloud: (name: string): string =>
      `Switched to Cloud: ${name}. Messages are sent to the provider of the model.`,
    toLocal: (name: string): string =>
      `Switched to Local: ${name}. The model runs on this computer.`,
    toNone: 'AI is off. The assistant only understands its built-in sentences about the calendar.',
    byCloud: (name: string): string => `Answered by the cloud model ${name}`,
    byLocal: (name: string): string => `Answered by the local model ${name} on this computer`
  },
  unknownError: 'An unknown error occurred.',
  errorWithCode: (code) => `Error: ${code}`,
  localLlmTest: 'What is the capital of Vietnam? Answer in one short sentence.',
  commandEmpty: 'The command is empty.',
  commandTooLong: (max) => `The command is longer than ${max} characters.`,
  browser: {
    signedIn: 'You are signed in. You can close this tab and go back to the app.',
    signInFailed: 'Sign-in failed. Please go back to Voice Calendar Agent.'
  }
}
