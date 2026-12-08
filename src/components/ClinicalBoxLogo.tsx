interface ClinicalBoxLogoProps {
  size?: 24 | 26 | 28 | 30 | 32 | 48;
  className?: string;
  forceLight?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<ClinicalBoxLogoProps['size']>, string> = {
  24: 'h-[24px] w-[24px]',
  26: 'h-[26px] w-[26px]',
  28: 'h-[28px] w-[28px]',
  30: 'h-[30px] w-[30px]',
  32: 'h-[32px] w-[32px]',
  48: 'h-[48px] w-[48px]',
};

/**
 * Reusable Clinical Box brand mark.
 * Automatically renders /logo-light.png in Light Mode (and @media print)
 * and /logo-dark.png in Dark Mode.
 */
export function ClinicalBoxLogo({
  size = 32,
  className = '',
  forceLight = false,
}: ClinicalBoxLogoProps) {
  const sizeClass = SIZE_CLASSES[size];

  if (forceLight) {
    return (
      <img
        src="/logo-light.png"
        alt="Clinical Box QBank"
        width={size}
        height={size}
        decoding="async"
        className={`shrink-0 object-contain ${sizeClass} ${className}`}
      />
    );
  }

  return (
    <span className={`inline-flex shrink-0 items-center justify-center ${sizeClass} ${className}`}>
      <img
        src="/logo-light.png"
        alt="Clinical Box QBank"
        width={size}
        height={size}
        decoding="async"
        className={`block dark:hidden print:block! object-contain ${sizeClass}`}
      />
      <img
        src="/logo-dark.png"
        alt="Clinical Box QBank"
        width={size}
        height={size}
        decoding="async"
        className={`hidden dark:block print:hidden! object-contain ${sizeClass}`}
      />
    </span>
  );
}
