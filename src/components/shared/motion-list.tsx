import { Children, type ReactNode } from "react";

type MotionListProps = {
  children: ReactNode;
  className?: string;
  maxAnimatedItems?: number;
};

/**
 * Short staggered entrance in CSS. The markup never depends on the motion
 * preference, so the server and the browser always render the same thing.
 */
export function MotionList({
  children,
  className,
  maxAnimatedItems = 8,
}: MotionListProps) {
  return (
    <div className={className}>
      {Children.map(children, (child, index) =>
        index < maxAnimatedItems ? (
          <div
            className="motion-list-item"
            style={{ animationDelay: `${15 + index * 35}ms` }}
          >
            {child}
          </div>
        ) : (
          <div>{child}</div>
        ),
      )}
    </div>
  );
}
