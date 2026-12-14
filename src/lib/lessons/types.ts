import type { SRSCategory } from '../srs/types'

export type Brush = 'green' | 'red' | 'blue' | 'yellow'
export interface LessonShape {
  orig: string
  dest?: string
  brush?: Brush
}

/** An interactive exercise inside a lesson; becomes an SRS card when the lesson is completed. */
export interface LessonTask {
  prompt: string
  /** UCI moves from the step's FEN: user, opponent, user… */
  solution: string[]
  /** Other first moves accepted for single-move tasks (e.g. 1.e4 or 1.d4 both claim the centre). */
  alsoAccept?: string[]
  success: string
  hint?: string
}

export interface LessonStep {
  fen: string
  /** Short explanation. `**bold**` is supported. */
  text: string
  shapes?: LessonShape[]
  task?: LessonTask
}

export interface Lesson {
  id: string
  tier: 1 | 2 | 3 | 4
  title: string
  category: SRSCategory
  summary: string
  steps: LessonStep[]
}

export interface CurriculumTier {
  tier: 1 | 2 | 3 | 4
  title: string
  range: string
  topics: { title: string; lessonId?: string }[]
}
