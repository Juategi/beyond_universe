import { pullUrl, REPOSITORY, type Pull } from "@universe/shared";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  agentPrompt,
  castVote,
  loadBoard,
  logout,
  sorted,
  type Board,
  type BoardItem,
  type Order,
} from "./board";

const CHECKS: Record<NonNullable<Pull["checks"]>, string> = {
  passed: "Checks passed",
  failed: "Checks failed",
  running: "Checks running",
};
const day = (ms: number) => new Date(ms).toLocaleDateString("en-US", { day: "numeric", month: "long" });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The game's proposals window. It shows the voting board and the prompt to create one. */
export default function Proposals({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [creating, setCreating] = useState(false);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.focus(); // allows scrolling with the arrow keys from the start
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="proposals"
      aria-label="Proposals"
      tabIndex={-1}
      onCancel={onClose}
      // The game listens to the keyboard on the window. It still needs to know when a key is released.
      onKeyDown={(e) => e.stopPropagation()}
    >
      <header>
        <h2>PROPOSALS</h2>
        <div role="group" aria-label="Section">
          <button type="button" aria-pressed={!creating} onClick={() => setCreating(false)}>
            Vote
          </button>
          <button type="button" aria-pressed={creating} onClick={() => setCreating(true)}>
            Create mine
          </button>
        </div>
        <button type="button" onClick={onClose}>
          Back to the game
        </button>
      </header>
      {creating ? <Create /> : <Vote onCreate={() => setCreating(true)} />}
    </dialog>
  );
}

function Vote({ onCreate }: { onCreate: () => void }) {
  const [board, setBoard] = useState<Board>();
  const [order, setOrder] = useState<Order>("votes");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    loadBoard().then(
      (data) => current && setBoard({ ...data, pulls: sorted(data.pulls, "votes") }),
      () => current && setError("Could not read the proposals. Check your connection."),
    );
    return () => {
      current = false;
    };
  }, []);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error && err.name === "Error" ? err.message : "Could not save the change.");
    } finally {
      setBusy(false);
    }
  }
  const vote = (item: BoardItem) =>
    run(async () => {
      const result = await castVote(item.number, !item.mine);
      // The list keeps its order so that it does not move under the cursor.
      setBoard(
        (b) => b && { ...b, pulls: b.pulls.map((p) => (p.number === item.number ? { ...p, ...result } : p)) },
      );
    });
  const signOut = () =>
    run(async () => {
      await logout();
      const data = await loadBoard();
      setBoard({ ...data, pulls: sorted(data.pulls, order) });
    });

  return (
    <section aria-label="Board" aria-busy={!board && !error}>
      {error && (
        <p role="alert" className="error">
          {error}{" "}
          {!board && (
            <a href={`https://github.com/${REPOSITORY}/pulls`} target="_blank" rel="noreferrer">
              View the proposals on GitHub
            </a>
          )}
        </p>
      )}
      {!board && !error && <p role="status">Looking for proposals…</p>}
      {board && (
        <>
          <Account board={board} busy={busy} onSignOut={() => void signOut()} />
          {board.pulls.length === 0 && (
            <div className="empty">
              <p>There are no open proposals yet.</p>
              <button type="button" className="primary" onClick={onCreate}>
                Create the first one
              </button>
            </div>
          )}
          {board.online && board.pulls.length > 1 && (
            <div role="group" aria-label="Order" className="order">
              {(["votes", "recent"] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={order === key}
                  onClick={() => {
                    setOrder(key);
                    setBoard({ ...board, pulls: sorted(board.pulls, key) });
                  }}
                >
                  {key === "votes" ? "Most voted" : "Most recent"}
                </button>
              ))}
            </div>
          )}
          {board.pulls.map((item) => (
            <Proposal
              key={item.number}
              item={item}
              online={board.online}
              canVote={!busy && board.steamId !== null && board.votesFrom === null}
              onVote={() => void vote(item)}
            />
          ))}
        </>
      )}
    </section>
  );
}

function Account({ board, busy, onSignOut }: { board: Board; busy: boolean; onSignOut: () => void }) {
  if (!board.online)
    return (
      <p className="account">
        Voting is not available right now. You can read the proposals and create yours.
      </p>
    );
  if (!board.steamId)
    return (
      <p className="account">
        <span>You have one vote for each proposal.</span>
        <a className="button" href="/api/steam">
          {board.simulated ? "Sign in with the Steam simulator" : "Sign in with Steam to vote"}
        </a>
      </p>
    );
  return (
    <p className="account">
      <span>
        {board.votesFrom
          ? `Your account is new. You can vote from ${day(board.votesFrom)}.`
          : "Vote for all the ones you like. You can withdraw a vote at any time."}
      </span>
      <button type="button" disabled={busy} onClick={onSignOut}>
        Sign out{board.simulated && " of the simulator"}
      </button>
    </p>
  );
}

function Proposal({
  item,
  online,
  canVote,
  onVote,
}: {
  item: BoardItem;
  online: boolean;
  canVote: boolean;
  onVote: () => void;
}) {
  return (
    <article aria-label={item.title}>
      {online && (
        <button
          type="button"
          className="vote"
          aria-pressed={item.mine}
          aria-label={item.mine ? "Withdraw my vote" : "Vote"}
          disabled={!canVote}
          onClick={onVote}
        >
          <strong>{item.votes}</strong>
          <span>{item.mine ? "Voted" : "Vote"}</span>
        </button>
      )}
      <div>
        <h3>{item.title}</h3>
        <p>{item.summary || "The author has not written a summary."}</p>
        <p className="meta">
          <span>
            {item.author}, {day(item.created)}
          </span>
          {item.checks && <span className={item.checks}>{CHECKS[item.checks]}</span>}
          {item.outdated > 0 && <span>Changed after {plural(item.outdated, "vote", "votes")}</span>}
        </p>
        <details>
          <summary>Full description</summary>
          <Description text={item.description} />
          <a href={pullUrl(item.number)} target="_blank" rel="noreferrer">
            View the changes on GitHub
          </a>
        </details>
      </div>
    </article>
  );
}

/** Headings and uninterpreted text. Anyone can write the description, so it is never turned into HTML. */
function Description({ text }: { text: string }) {
  const blocks = text.split(/\n(?=#{1,6}\s)|(?<=^#{1,6}\s[^\n]*)\n/m).filter((block) => block.trim());
  return blocks.map((block, i) =>
    /^#{1,6}\s/.test(block) ? <h4 key={i}>{block.replace(/^#+\s+/, "")}</h4> : <p key={i}>{block.trim()}</p>,
  );
}

function Create() {
  const area = useRef<HTMLTextAreaElement>(null);
  const [idea, setIdea] = useState("");
  const [status, setStatus] = useState("");
  const prompt = agentPrompt(idea);
  async function copy() {
    let done = true;
    try {
      await navigator.clipboard.writeText(prompt);
    } catch {
      area.current!.select();
      done = document.execCommand("copy");
    }
    setStatus(done ? "Copied. Paste it into your agent." : "Select the text and copy it by hand.");
  }
  return (
    <section aria-label="Create a proposal" className="create">
      <p>
        You do not need to know how to code. Your AI agent downloads the game, makes the change with you and
        publishes it as a pull request, which appears here for everyone to vote on. You need an agent that can
        use your computer, such as Claude Code or Codex, and a GitHub account.
      </p>
      <label>
        What would you like to change?
        <textarea
          rows={3}
          maxLength={2000}
          value={idea}
          placeholder="For example, make it rain now and then. If you leave this empty, the agent will ask you."
          onChange={(e) => {
            setIdea(e.target.value);
            setStatus("");
          }}
        />
      </label>
      <div className="copy">
        <button type="button" className="primary" onClick={() => void copy()}>
          Copy the prompt
        </button>
        <span role="status">{status}</span>
      </div>
      <label>
        Prompt for your agent
        <textarea ref={area} readOnly rows={12} value={prompt} />
      </label>
      <p>
        Most people will vote after reading only the title and the summary. Before publishing, check that they
        explain what players will notice in the game.
      </p>
    </section>
  );
}
