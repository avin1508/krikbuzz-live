// Dummy data for the UI-only phase.
// Shapes follow the API contract, so later we only swap this file for real API calls.

// Test accounts (passwords only exist here, in the dummy phase).
export const DUMMY_ACCOUNTS = [
  { id: 'u_fan', name: 'Demo Fan', email: 'fan@krikbuzz.dev', password: 'fan12345', role: 'fan' },
  { id: 'u_admin', name: 'Demo Admin', email: 'admin@krikbuzz.dev', password: 'admin123', role: 'admin' },
];

// GET /api/matches
export const DUMMY_MATCHES = [
  {
    id: 'demo',
    title: 'Mumbai Monsoons vs Chennai Cyclones',
    status: 'live',
    teams: [
      { code: 'MUM', name: 'Mumbai Monsoons' },
      { code: 'CHE', name: 'Chennai Cyclones' },
    ],
    score: { battingTeam: 'CHE', runs: 87, wickets: 3, overs: '10.2' },
  },
];

// Fictional squads in batting order (no real players, so no made-up stats about real people).
export const DUMMY_TEAMS = {
  MUM: {
    code: 'MUM',
    name: 'Mumbai Monsoons',
    players: ['Arjun Mehta', 'Rohan Kulkarni', 'Kabir Shah', 'Vikram Rao', 'Aditya Joshi', 'Siddharth Nair',
      'Yash Patil', 'Imran Qureshi', 'Dev Malhotra', 'Karan Bhat', 'Nikhil Desai'],
  },
  CHE: {
    code: 'CHE',
    name: 'Chennai Cyclones',
    players: ['Surya Raghavan', 'Pranav Iyer', 'Harish Kumar', 'Vijay Subramanian', 'Ashwin Menon', 'Rahul Venkat',
      'Gautam Pillai', 'Manoj Krishnan', 'Dinesh Babu', 'Sai Kiran', 'Tarun Reddy'],
  },
};

// GET /api/matches/demo -> match info + scoreboard snapshot + recent balls + innings summaries.
// Scenario: 2nd innings, Chennai chasing 169.
export const DUMMY_MATCH_DETAIL = {
  match: DUMMY_MATCHES[0],
  scoreboard: {
    innings: 2,
    oversPerInnings: 20,
    battingTeam: { code: 'CHE', name: 'Chennai Cyclones' },
    bowlingTeam: { code: 'MUM', name: 'Mumbai Monsoons' },
    runs: 87,
    wickets: 3,
    legalBalls: 62, // 10.2 overs
    extras: 6,
    target: 169,
    firstInnings: { teamCode: 'MUM', runs: 168, wickets: 6, legalBalls: 120 },
    batters: [
      { name: 'Pranav Iyer', runs: 34, balls: 24, fours: 3, sixes: 1, onStrike: true },
      { name: 'Vijay Subramanian', runs: 12, balls: 10, fours: 1, sixes: 0, onStrike: false },
    ],
    bowler: { name: 'Dev Malhotra', legalBalls: 14, runs: 19, wickets: 1 },
  },
  // Every ball has an increasing seq, like the real feed.
  // `score` = team score right after that ball.
  balls: [
    {
      seq: 141, matchNumber: 1, innings: 2, over: 10, batter: 'Vijay Subramanian', nonStriker: 'Pranav Iyer', bowler: 'Dev Malhotra',
      runs: 0, extras: { type: 'wide', runs: 1 }, legal: false, wicket: null,
      score: { runs: 82, wickets: 3, legalBalls: 60 },
      commentary: 'Dev Malhotra to Vijay Subramanian, wide. Slides down the leg side.',
    },
    {
      seq: 142, matchNumber: 1, innings: 2, over: 10, batter: 'Vijay Subramanian', nonStriker: 'Pranav Iyer', bowler: 'Dev Malhotra',
      runs: 1, extras: null, legal: true, wicket: null,
      score: { runs: 83, wickets: 3, legalBalls: 61 },
      commentary: 'Dev Malhotra to Vijay Subramanian, worked off the pads for a single.',
    },
    {
      seq: 143, matchNumber: 1, innings: 2, over: 10, batter: 'Pranav Iyer', nonStriker: 'Vijay Subramanian', bowler: 'Dev Malhotra',
      runs: 4, extras: null, legal: true, wicket: null,
      score: { runs: 87, wickets: 3, legalBalls: 62 },
      commentary: 'Dev Malhotra to Pranav Iyer, FOUR! Driven hard through the covers.',
    },
  ],
  // AI innings summaries (G2). The 1st innings is already over.
  summaries: [
    {
      innings: 1,
      teamCode: 'MUM',
      score: { runs: 168, wickets: 6, legalBalls: 120 },
      summary: 'Mumbai Monsoons posted 168/6 after a steady start and a strong finish in the final overs.',
      highlights: [
        'Arjun Mehta top-scored with 58 off 39 balls',
        'Sai Kiran was the best bowler with 3/27',
        'Mumbai hit 9 sixes in the innings',
      ],
    },
  ],
};

// GET /api/matches/demo/leaderboard (starting points). Bots keep predicting in the fake server.
export const DUMMY_LEADERBOARD = [
  { userId: 'bot_1', name: 'CoverDrive', points: 86 },
  { userId: 'bot_2', name: 'YorkerQueen', points: 79 },
  { userId: 'bot_3', name: 'SpinWizard', points: 64 },
  { userId: 'bot_4', name: 'StumpCam', points: 52 },
  { userId: 'bot_5', name: 'BoundaryBoy', points: 47 },
  { userId: 'bot_6', name: 'DeepSquareLeg', points: 33 },
  { userId: 'bot_7', name: 'MidOnMaestro', points: 21 },
];

// GET /api/matches/demo/chat (recent messages, oldest first).
export const DUMMY_CHAT = [
  { id: 'c1', userId: 'bot_1', name: 'CoverDrive', text: 'Pranav looking solid today 🔥', createdAt: '2026-12-22T14:02:00.000Z' },
  { id: 'c2', userId: 'bot_3', name: 'SpinWizard', text: 'Need 82 off 58, very gettable', createdAt: '2026-12-22T14:02:30.000Z' },
  { id: 'c3', userId: 'bot_2', name: 'YorkerQueen', text: 'Dev Malhotra has to bowl tighter lines', createdAt: '2026-12-22T14:03:10.000Z' },
];

// Extra state the fake live server needs to keep simulating the chase.
// (Deleted when the real backend simulator exists.)
export const DUMMY_SIM_SEED = {
  outBatters: [
    { name: 'Surya Raghavan', runs: 21, balls: 15, fours: 3, sixes: 0 },
    { name: 'Harish Kumar', runs: 14, balls: 12, fours: 1, sixes: 0 },
    { name: 'Ashwin Menon', runs: 0, balls: 2, fours: 0, sixes: 0 },
  ],
  yetToBat: ['Rahul Venkat', 'Gautam Pillai', 'Manoj Krishnan', 'Dinesh Babu', 'Sai Kiran', 'Tarun Reddy'],
  // Over N is bowled by bowlers[N % 5], so over 10 is Dev Malhotra.
  bowlers: [
    { name: 'Dev Malhotra', legalBalls: 14, runs: 19, wickets: 1 },
    { name: 'Karan Bhat', legalBalls: 12, runs: 18, wickets: 1 },
    { name: 'Nikhil Desai', legalBalls: 12, runs: 17, wickets: 0 },
    { name: 'Yash Patil', legalBalls: 12, runs: 14, wickets: 1 },
    { name: 'Imran Qureshi', legalBalls: 12, runs: 19, wickets: 0 },
  ],
};
