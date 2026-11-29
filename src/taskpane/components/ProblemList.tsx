import { Button, Tooltip } from "@fluentui/react-components";
import { ArrowRightRegular } from "@fluentui/react-icons";
import type { Problem } from "../../word";

interface ProblemListProps {
  problems: Problem[];
  onReveal: (id: number) => void;
}

export function ProblemList({ problems, onReveal }: ProblemListProps) {
  if (problems.length === 0) {
    return (
      <div className="wc-empty">
        Nothing to fix.
        <br />
        Missing names, duplicate variables and cycles will show up here.
      </div>
    );
  }

  return (
    <div className="wc-list">
      {problems.map((problem, index) => (
        <div className="wc-problem" key={`${problem.kind}-${problem.controlId ?? problem.label}-${index}`}>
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
