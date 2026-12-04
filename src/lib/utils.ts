import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// Teach tailwind-merge the app type scale (globals.css @theme). Without this it reads
// `text-3` as a text colour and drops it when merged with `text-muted-foreground`.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["1", "2", "3", "4", "5", "6", "7", "8"],
      tracking: ["caps"],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
