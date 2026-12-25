/**
 * The answer panel's slider colour, by the number alone: red to 25, yellow
 * below 75, light green below 100 and green at 100. The class names are whole
 * so Tailwind finds them. A marked card's bar is grey.
 */
const level = (value: number) => (value <= 25 ? 0 : value < 75 ? 1 : value < 100 ? 2 : 3);

const SLIDER = [
  "[&_[data-slot=slider-range]]:bg-destructive [&_[data-slot=slider-thumb]]:border-destructive",
  "[&_[data-slot=slider-range]]:bg-chart-3 [&_[data-slot=slider-thumb]]:border-chart-3",
  "[&_[data-slot=slider-range]]:bg-success/55 [&_[data-slot=slider-thumb]]:border-success/55",
  "[&_[data-slot=slider-range]]:bg-success [&_[data-slot=slider-thumb]]:border-success",
];

export const sureSlider = (value: number) => SLIDER[level(value)];
