import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import Skeleton from '../ui/Skeleton.jsx';
import { askQuestion } from '../../store/askSlice.js';
import useSpeechInput from '../../hooks/useSpeechInput.js';

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who has the most wickets?',
  'What is the required run rate?',
  'How many sixes so far?',
  'Who won the last IPL?', // shows a refusal: not in this match's data
];

function AnswerCard({ item }) {
  if (item.status === 'loading') {
    return (
      <div className="space-y-2 rounded-xl border border-slate-800 p-3">
        <span className="sr-only">Checking the match data…</span>
        <Skeleton className="h-3 w-11/12" />
        <Skeleton className="h-3 w-3/4" />
      </div>
    );
  }
  if (item.status === 'error') {
    return <p className="rounded-xl border border-red-900/60 bg-red-950/30 p-3 text-sm text-red-300">{item.error}</p>;
  }
  return (
    <div
      className={`rounded-xl border p-3 text-sm ${
        item.refused ? 'border-amber-400/30 bg-amber-400/5' : 'border-emerald-400/30 bg-emerald-400/5'
      }`}
    >
      <span
        className={`mb-1.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
          item.refused ? 'bg-amber-400/15 text-amber-300' : 'bg-emerald-400/15 text-emerald-300'
        }`}
      >
        {item.refused ? 'Not in match data' : 'From match data'}
      </span>
      <p>{item.answer}</p>
    </div>
  );
}

export default function AskPanel({ matchId }) {
  const dispatch = useDispatch();
  const history = useSelector((state) => state.ask.history);
  const [question, setQuestion] = useState('');
  const asking = history[0]?.status === 'loading';

  function ask(text) {
    const q = text.trim();
    if (!q || asking) return;
    dispatch(askQuestion({ matchId, question: q }));
    setQuestion('');
  }

  const voice = useSpeechInput((transcript) => ask(transcript));

  return (
    <section aria-labelledby="ask-title" className="space-y-4">
      <div>
        <h2 id="ask-title" className="font-semibold">Ask the match</h2>
        <p className="mt-1 text-sm text-slate-400">
          Answers come only from this match&apos;s live data. If the data can&apos;t answer, it says so.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
        className="flex gap-2"
      >
        <label htmlFor="ask-input" className="sr-only">
          Your question
        </label>
        <input
          id="ask-input"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={300}
          placeholder={voice.listening ? 'Listening…' : 'e.g. Who is the top scorer?'}
          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
        />
        {voice.supported && (
          <button
            type="button"
            onClick={voice.listening ? voice.stop : voice.start}
            aria-pressed={voice.listening}
            aria-label={voice.listening ? 'Stop voice input' : 'Ask with your voice'}
            className={`rounded-lg border px-3 text-lg ${
              voice.listening ? 'animate-pulse border-red-500 bg-red-500/20' : 'border-slate-700 hover:bg-slate-800'
            }`}
          >
            🎤
          </button>
        )}
        <button
          type="submit"
          disabled={!question.trim() || asking}
          className="rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Ask
        </button>
      </form>
      {voice.error && (
        <p role="alert" className="text-xs text-red-400">
          {voice.error}
        </p>
      )}

      <div className="flex flex-wrap gap-2" aria-label="Suggested questions">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => ask(s)}
            disabled={asking}
            className="rounded-full border border-slate-700 px-3 py-1 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>

      {/* aria-live: the new answer is read out when it arrives */}
      <div aria-live="polite" className="space-y-4">
        {history.length === 0 && (
          <p className="py-6 text-center text-sm text-slate-400">Ask anything about this match: scores, players, the chase.</p>
        )}
        {history.map((item) => (
          <div key={item.id} className="space-y-2">
            <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-slate-800 px-3 py-2 text-sm">{item.question}</p>
            <AnswerCard item={item} />
          </div>
        ))}
      </div>
    </section>
  );
}
