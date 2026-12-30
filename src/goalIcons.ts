import {
  BedDouble, Bike, BookOpen, Briefcase, ChefHat, Code2, Dog, Dumbbell, Footprints,
  GlassWater, GraduationCap, House, Music, NotebookPen, PersonStanding, PiggyBank,
  Smartphone, Target, Waves, Wind, type LucideIcon,
} from 'lucide-react'
import type {goalIcon} from '../supabase/functions/_shared/goalIcon'

export const icons = {
  gym: Dumbbell, book: BookOpen, mind: Wind, run: Footprints, bike: Bike,
  swim: Waves, sleep: BedDouble, water: GlassWater, food: ChefHat,
  study: GraduationCap, write: NotebookPen, music: Music, money: PiggyBank,
  home: House, code: Code2, project: Briefcase, yoga: PersonStanding,
  phone: Smartphone, dog: Dog, target: Target,
} satisfies Record<ReturnType<typeof goalIcon>, LucideIcon>
