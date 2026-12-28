import type { XpSkill } from '../core/events/types';
import { PixelSprite } from './PixelSprite';
import type { XpDropEntry } from './xpDrops';

const SKILL_ICON_URL: Record<XpSkill, string> = {
  attack: '/assets/ui/skill-attack.png',
  strength: '/assets/ui/skill-strength.png',
  defence: '/assets/ui/skill-defence.png',
  ranged: '/assets/ui/skill-ranged.png',
  magic: '/assets/ui/skill-magic.png',
  hitpoints: '/assets/ui/skill-hitpoints.png',
};

const XP_FORMAT = new Intl.NumberFormat('en-US');

/** One drop's skill icons and text. */
export function XpDropContent({
  drop,
  showIcons,
  showPredictedHit,
}: {
  drop: XpDropEntry;
  showIcons: boolean;
  showPredictedHit: boolean;
}) {
  const total = drop.skills.reduce((sum, skill) => sum + skill.amount, 0);
  return (
    <>
      {/* Natural sprite dimensions preserve the original 1× layout. */}
      {showIcons &&
        drop.skills.map(({ skill }) => (
          <PixelSprite key={skill} className="xp-drop__icon" src={SKILL_ICON_URL[skill]} alt={skill} />
        ))}
      <span className="xp-drop__text">
        {showPredictedHit && drop.predictedHit > 0
          ? `${XP_FORMAT.format(total)} (${drop.predictedHit})`
          : XP_FORMAT.format(total)}
      </span>
    </>
  );
}
