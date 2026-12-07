import { Button, Tooltip } from "@fluentui/react-components";
import { ArrowRightRegular, CheckmarkCircleRegular, WarningRegular } from "@fluentui/react-icons";
import type { Problem } from "../../word";

interface ProblemListProps {
  problems: Problem[];
  onReveal: (id: number) => void;
}

export function ProblemList({ problems, onReveal }: ProblemListProps) {
  if (problems.length === 0) {
    return (
      <div className="wc-empty">
        <span className="wc-empty-icon wc-empty-icon--success" aria-hidden>
          <CheckmarkCircleRegular />
        </span>
        <strong>Everything checks out</strong>
        <span>Missing names, duplicate variables and cycles will show up here.</span>
      </div>
    );
  }

  return (
    <div className="wc-list">
      {problems.map((problem, index) => (
        <div className="wc-problem" key={`${problem.kind}-${problem.controlId ?? problem.label}-${index}`}>
          <span className="wc-problem-icon" aria-hidden>
            <WarningRegular />
          </span>
          <div className="wc-problem-body">
            <div className="wc-problem-label">{problem.label}</div>
            <div className="wc-problem-message">{problem.message}</div>
          </div>
          {problem.controlId !== undefined && (
            <Tooltip content="Go to field" relationship="label">
              <Button
                size="small"
                appearance="subtle"
                icon={<ArrowRightRegular />}
                onClick={() => onReveal(problem.controlId as number)}
                aria-label="Go to field"
              />
            </Tooltip>
          )}
        </div>
      ))}
    </div>
  );
}
