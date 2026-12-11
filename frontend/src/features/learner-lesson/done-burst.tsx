/**
 * Q430: the short celebration of the lesson and unit completion screens, 12
 * brand dots that fly out once (learner-motion.css). Decoration only: hidden
 * from screen readers, never in the way of a click, and invisible when motion
 * is reduced (learner.css keeps the dots at opacity 0).
 */
export function DoneBurst() {
  return (
    <span className="done-burst" aria-hidden="true">
      {Array.from({ length: 12 }, (_, index) => (
        <i key={index} />
      ))}
    </span>
  );
}
