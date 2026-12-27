// A slider beside number inputs (components.md `slider`). On Base UI directly, not shadcn's copy:
// that one can't name its thumbs, and a range has two that a screen reader must tell apart.
import { Slider } from '@base-ui/react/slider';

export function RangeSlider({
  values,
  labels,
  unset,
  valueText,
  max,
  step,
  disabled,
  onChange,
  onCommit,
}: {
  /** One value per thumb. */
  values: number[];
  /** What each thumb sets. */
  labels: string[];
  /** Nothing is chosen yet: the thumbs wait at `values`, muted, and no part of the track is filled. */
  unset: boolean;
  valueText: (value: number) => string;
  max: number;
  step: number;
  disabled: boolean;
  onChange: (values: number[]) => void;
  /** The thumb was let go, or moved by a key. */
  onCommit: () => void;
}) {
  return (
    <Slider.Root
      value={values}
      min={0}
      max={max}
      step={step}
      disabled={disabled}
      thumbAlignment="edge"
      onValueChange={(next) => {
        onChange([...next]);
      }}
      onValueCommitted={onCommit}
    >
      <Slider.Control className="flex w-full touch-none items-center py-2 select-none data-disabled:opacity-50">
        <Slider.Track className="relative h-1.5 w-full rounded-full bg-input/40">
          {!unset && <Slider.Indicator className="h-full rounded-full bg-primary" />}
          {values.map((_, index) => (
            <Slider.Thumb
              key={index}
              index={index}
              getAriaLabel={() => labels[index] ?? ''}
              getAriaValueText={(_formatted, value) => valueText(value)}
              data-unset={unset || undefined}
              className="size-4 rounded-full border-2 border-primary bg-card data-unset:border-input outline-none hover:ring-3 hover:ring-ring/50 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
            />
          ))}
        </Slider.Track>
      </Slider.Control>
    </Slider.Root>
  );
}
