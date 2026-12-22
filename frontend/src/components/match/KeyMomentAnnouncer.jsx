import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';

function describe(ball) {
  if (ball.result) return `End of match. ${ball.result}.`;
  if (ball.endOfInnings) return `End of innings. ${ball.score.runs} for ${ball.score.wickets}.`;
  if (ball.wicket) return `Wicket! ${ball.wicket.playerOut} is out. Score ${ball.score.runs} for ${ball.score.wickets}.`;
  if (ball.runs === 6) return `Six by ${ball.batter}. Score ${ball.score.runs} for ${ball.score.wickets}.`;
  if (ball.runs === 4) return `Four by ${ball.batter}. Score ${ball.score.runs} for ${ball.score.wickets}.`;
  return null; // ordinary balls are not announced, so a screen reader isn't talking every 3 seconds
}

// Invisible live region: screen readers hear only the big moments.
export default function KeyMomentAnnouncer() {
  const lastBall = useSelector((state) => state.match.balls[state.match.balls.length - 1]);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const text = lastBall && describe(lastBall);
    if (text) setMessage(text);
  }, [lastBall]);

  return (
    <div className="sr-only" aria-live="polite" aria-atomic="true">
      {message}
    </div>
  );
}
