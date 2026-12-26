export interface Chapter {
  name: string;
  tier: string;
  accuracy: number;
  pyq: number;
  confidence: string;
  status: string;
  lectures: number;
  backlog: number;
  mastery: number;
  lastLectureNumber?: number;
  awardedLectureNumbers?: number[];
}

export interface SyllabusData {
  Physics: Chapter[];
  Chemistry: Chapter[];
  Mathematics: Chapter[];
  Biology?: Chapter[];
}

export const defaultChapter = (name: string, tier: string): Chapter => ({
  name,
  tier,
  accuracy: 0,
  pyq: 0,
  confidence: "Not Started",
  status: "gray",
  lectures: 0,
  backlog: 0,
  mastery: 0,
});

export const initialSyllabusData: SyllabusData = {
  Physics: [
    defaultChapter("Mathematical Tools", "B"),
    defaultChapter("Laws of Motion", "S"),
    defaultChapter("Work, Energy and Power", "S"),
    defaultChapter("System of Particles and Rotational Motion", "S"),
    defaultChapter("Thermodynamics", "S"),
    defaultChapter("Motion in a Straight Line", "A"),
    defaultChapter("Motion in a Plane", "A"),
    defaultChapter("Gravitation", "A"),
    defaultChapter("Mechanical Properties of Fluids", "A"),
    defaultChapter("Kinetic Theory of Gases", "A"),
    defaultChapter("Oscillations", "A"),
    defaultChapter("Waves", "A"),
    defaultChapter("Units and Measurements", "B"),
    defaultChapter("Mechanical Properties of Solids", "B"),
    defaultChapter("Thermal Properties of Matter", "B"),
  ],
  Chemistry: [
    defaultChapter("Structure of Atom", "S"),
    defaultChapter("Chemical Bonding and Molecular Structure", "S"),
    defaultChapter("Thermodynamics", "S"),
    defaultChapter("Equilibrium", "S"),
    defaultChapter("Organic Chemistry: Basic Principles", "S"),
    defaultChapter("Hydrocarbons", "S"),
    defaultChapter("Classification of Elements and Periodicity", "A"),
    defaultChapter("States of Matter (Gases & Liquids)", "A"),
    defaultChapter("Redox Reactions", "A"),
    defaultChapter("Some Basic Concepts of Chemistry", "B"),
    defaultChapter("s-Block Elements", "B"),
    defaultChapter("p-Block Elements (Group 13 & 14)", "B"),
    defaultChapter("Hydrogen", "C"),
    defaultChapter("Environmental Chemistry", "C"),
  ],
  Mathematics: [
    defaultChapter("Basic Mathematics", "B"),
    defaultChapter("Functions", "S"),
    defaultChapter("Trigonometric Functions", "S"),
    defaultChapter("Complex Numbers", "S"),
    defaultChapter("Quadratic Equations", "S"),
    defaultChapter("Sequences and Series", "S"),
    defaultChapter("Straight Lines", "S"),
    defaultChapter("Conic Sections", "S"),
    defaultChapter("Limits and Derivatives", "S"),
    defaultChapter("Permutations and Combinations", "A"),
    defaultChapter("Binomial Theorem", "A"),
    defaultChapter("Introduction to 3D Geometry", "A"),
    defaultChapter("Probability", "A"),
    defaultChapter("Sets and Relations", "B"),
    defaultChapter("Mathematical Induction", "C"),
    defaultChapter("Linear Inequalities", "C"),
    defaultChapter("Statistics", "C"),
  ],
  Biology: [
    defaultChapter("The Living World", "C"),
    defaultChapter("Biological Classification", "A"),
    defaultChapter("Plant Kingdom", "A"),
    defaultChapter("Animal Kingdom", "S"),
    defaultChapter("Morphology of Flowering Plants", "A"),
    defaultChapter("Anatomy of Flowering Plants", "A"),
    defaultChapter("Cell: The Unit of Life", "S"),
    defaultChapter("Biomolecules", "S"),
    defaultChapter("Cell Cycle and Cell Division", "S"),
    defaultChapter("Photosynthesis in Higher Plants", "A"),
    defaultChapter("Respiration in Plants", "A"),
    defaultChapter("Human Reproduction", "S"),
    defaultChapter("Principles of Inheritance and Variation", "S"),
    defaultChapter("Molecular Basis of Inheritance", "S"),
    defaultChapter("Biotechnology: Principles and Processes", "S"),
    defaultChapter("Human Health and Disease", "A"),
    defaultChapter("Ecosystem", "B"),
    defaultChapter("Biodiversity and Conservation", "B"),
  ],
};
