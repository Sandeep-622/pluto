export type BookScope = "mixed" | "adult-focused" | "adult-only" | "pediatric" | "obstetric" | "unknown";
export type BookMetadata = {
  bookId: string;
  filename: string;
  specialties: string[];
  keywords: string[];
  sourceType: "textbook" | "review" | "casebook" | "unknown";
  populationScope: BookScope;
  verification: "title-scope" | "filename-only";
  references: string[];
  note?: string;
};

// References establish title-level scope, not the edition or contents of an uploaded PDF.
const catalogueEntries: readonly Omit<BookMetadata, "keywords" | "sourceType">[] = [
  { bookId: "fitzpatrick-dermatology", filename: "1.FITZPATRICK`s Dermatology in General Medicine.pdf", specialties: ["dermatology"], populationScope: "mixed", verification: "title-scope", references: ["https://searchworks.stanford.edu/view/L302470"] },
  { bookId: "100-cases-clinical-medicine", filename: "100 Cases in Clinical Medicine (gnv64).pdf", specialties: ["clinical medicine"], populationScope: "mixed", verification: "title-scope", references: ["https://www.routledge.com/100-Cases-in-Clinical-Medicine/Shamil-Ravi/p/book/9781032363790"] },
  { bookId: "100-cases-surgery", filename: "100 Cases in Surgery.pdf", specialties: ["surgery"], populationScope: "mixed", verification: "title-scope", references: ["https://www.routledge.com/100-Cases-in-Surgery/Burnand-Gossage-Modarai-Sahai-Worth/p/book/9781444174274"] },
  { bookId: "saxena-obstetrics-gynecology", filename: "A Practical Guide to Obstetrics & Gynecology - Richa Saxena (2015) [PDF] [UnitedVRG].pdf", specialties: ["obstetrics", "gynecology"], populationScope: "obstetric", verification: "title-scope", references: ["https://books.google.com/books/about/A_Practical_Guide_to_Obstetrics_Gynecolo.html?id=vZoHCgAAQBAJ"], note: "Reproductive, maternal and fetal scope; not proof that every passage concerns pregnancy." },
  { bookId: "short-course-psychiatry", filename: "A-Short-Course-in-Psychiatry.pdf", specialties: ["psychiatry"], populationScope: "unknown", verification: "filename-only", references: [], note: "Exact title/author could not be verified. Do not equate this with A Short Textbook of Psychiatry." },
  { bookId: "anesthesiology-examination", filename: "Anesthesiology Examination and Board Review, 7E (2012) [PDF] [UnitedVRG].pdf", specialties: ["anesthesiology"], populationScope: "mixed", verification: "title-scope", references: ["https://books.google.com/books/about/Anesthesiology_Examination_and_Board_Rev.html?id=e8sTAgAAQBAJ"], note: "Publisher record dates the seventh edition to 2013; filename year is unverified." },
  { bookId: "brs-gross-anatomy", filename: "BRS- Gross Anatomy [K.W.Chung, H.M.Chung] 7 Edition.pdf", specialties: ["anatomy", "basic science"], populationScope: "mixed", verification: "title-scope", references: ["https://books.google.com/books/about/Gross_Anatomy.html?id=tJPUbwAACAAJ"] },
  { bookId: "bailey-love-surgery", filename: "Bailey And Love__s Short Practice of Surgery. 25th Edition.pdf", specialties: ["surgery"], populationScope: "mixed", verification: "title-scope", references: ["https://pmc.ncbi.nlm.nih.gov/articles/PMC3025222/"] },
  { bookId: "case-files-critical-care", filename: "Case FIles - Critical Care (LANGE) [PDF][tahir99] VRG.pdf", specialties: ["critical care"], populationScope: "mixed", verification: "title-scope", references: ["https://welch.jhmi.edu/featured/welch-collections/new-medical-resource-all-jhu-case-files-collection-mcgraw-hill"] },
  { bookId: "150-ecg-problems", filename: "ECG Problems (150).pdf", specialties: ["cardiology", "electrocardiography"], populationScope: "unknown", verification: "filename-only", references: ["https://shop.elsevier.com/books/150-ecg-problems/hampton/978-0-7020-4645-2"], note: "Publisher verifies a likely matching title, but filename alone does not establish author/edition or exclusive population." },
  { bookId: "first-aid-qa-step1", filename: "First Aid Q&A for the USMLE Step 1.PDF", specialties: ["basic science", "exam review"], populationScope: "mixed", verification: "title-scope", references: ["https://www.mheducation.com/highered/mhp/product/first-aid-q-usmle-step-1-third-edition.html"] },
  { bookId: "ghai-pediatrics", filename: "Ghai Essential Pediatrics ( PDFDrive ).pdf", specialties: ["pediatrics", "neonatology", "adolescent health"], populationScope: "pediatric", verification: "title-scope", references: ["https://www.cbspd.com/product/GHAI-Essential-Pediatrics-As-per-the-latest-CBME-Guidelines---Competency-Based-Undergraduate-Curriculum-for-the-Indian-Medical-Graduate"], note: "Infant, child and adolescent scope; edition and precise clinical age limits of this PDF are unverified." },
  { bookId: "goljan-high-yield", filename: "Goljan_High Yield Questions for USMLE.pdf", specialties: ["exam review"], populationScope: "unknown", verification: "filename-only", references: [], note: "No reliable exact bibliographic match found; do not assume this is a particular Goljan pathology edition." },
  { bookId: "harrison-internal-medicine", filename: "Harrison_s Principles of Internal Medicine 19th Edition.pdf", specialties: ["internal medicine"], populationScope: "adult-focused", verification: "title-scope", references: ["https://searchworks.stanford.edu/view/L313233", "https://www.mheducation.com/highered/digital-products/compass/med-student/harrisons-principles-of-internal-medicine.html"], note: "Adult internal-medicine orientation, not a guarantee of adult-only passages." },
  { bookId: "khanna-dermatology-std", filename: "Illustrated Synopsis of Dermatology and Sexually Transmitted Diseases - Neena Khanna.pdf", specialties: ["dermatology", "sexually transmitted infections"], populationScope: "mixed", verification: "title-scope", references: ["https://evolve.elsevier.com/cs/product/9788131266991"] },
  { bookId: "kanski-ophthalmology", filename: "Kanski_s Clinical Ophthalmology - Eighth Edition [2016][UnitedVRG].pdf", specialties: ["ophthalmology"], populationScope: "mixed", verification: "title-scope", references: ["https://shop.elsevier.com/books/kanskis-clinical-ophthalmology/kanski/978-0-7020-5572-0"] },
  { bookId: "lippincott-biochemistry", filename: "Lippincott Biochemistry 6th Edition.pdf", specialties: ["biochemistry", "basic science"], populationScope: "mixed", verification: "title-scope", references: ["https://medicine.lww.com/Book/ShowWithResource/359602?resourceId=375207"] },
  { bookId: "ali-dermatology-board-review", filename: "Mcgraw-Hill Specialty Board Review Dermatology- Ali, Asra [SRG].pdf", specialties: ["dermatology", "exam review"], populationScope: "mixed", verification: "title-scope", references: ["https://books.google.com/books/about/McGraw_Hill_Specialty_Board_Review_Derma.html?id=QD8r-XYMtT0C"], note: "Includes pediatric dermatology; the reader's training level is not a patient age." },
  { bookId: "pathoma-pathology", filename: "Pathoma_Fundamentals_of_Pathology.pdf", specialties: ["pathology", "basic science"], populationScope: "mixed", verification: "title-scope", references: ["https://www.pathoma.com/"], note: "Pathology course review, not a patient-care manual." },
  { bookId: "levinson-medical-microbiology", filename: "Review of Medical Microbiology, 13E [PDF][tahir99] VRG.pdf", specialties: ["microbiology", "immunology", "infectious disease"], populationScope: "mixed", verification: "title-scope", references: ["https://books.google.com/books/about/Review_of_Medical_Microbiology_and_Immun.html?id=ynM-AwAAQBAJ"] },
  { bookId: "robbins-cotran-pathology", filename: "Robbins & Cotran Pathologic Basis of Disease, 9e ( PDFDrive ).pdf", specialties: ["pathology", "basic science"], populationScope: "mixed", verification: "title-scope", references: ["https://searchworks.stanford.edu/view/L308717"] },
  { bookId: "rosen-emergency-medicine", filename: "Rosens Emergency Medicine, 8th Edition 2014.pdf", specialties: ["emergency medicine"], populationScope: "mixed", verification: "title-scope", references: ["https://shop.elsevier.com/books/rosens-emergency-medicine-concepts-and-clinical-practice-2-volume-set/marx/978-1-4557-0605-1"] },
  { bookId: "road-map-emergency-medicine", filename: "USMLE Road Map Emergency Medicine.pdf", specialties: ["emergency medicine", "exam review"], populationScope: "mixed", verification: "title-scope", references: ["https://www.mheducation.com/highered/mhp/product/usmle-road-map-emergency-medicine.html"] },
  { bookId: "williams-obstetrics", filename: "williams-obstetrics.pdf", specialties: ["obstetrics"], populationScope: "obstetric", verification: "title-scope", references: ["https://searchworks.stanford.edu/view/L342793"], note: "Maternal/fetal scope, with newborn content; edition of the uploaded file is unknown." }
];

export const specialtyVocabulary = ["clinical medicine", "internal medicine", "dermatology", "surgery", "obstetrics", "gynecology", "psychiatry", "anesthesiology", "anatomy", "basic science", "critical care", "cardiology", "electrocardiography", "exam review", "pediatrics", "neonatology", "adolescent health", "sexually transmitted infections", "ophthalmology", "biochemistry", "pathology", "microbiology", "immunology", "infectious disease", "emergency medicine", "physiotherapy", "rehabilitation", "neurology", "orthopedics", "respiratory medicine"] as const;

const aliases: Record<string, string[]> = {
  "clinical medicine": ["general medicine", "clinical cases"],
  "internal medicine": ["general medicine", "adult medicine", "clinical diagnosis"],
  dermatology: ["skin", "cutaneous disease"], surgery: ["operative care", "perioperative care"],
  obstetrics: ["pregnancy", "maternal health", "fetal health", "childbirth"], gynecology: ["reproductive health"],
  psychiatry: ["mental health"], anesthesiology: ["anaesthesia", "anesthesia"], anatomy: ["gross anatomy"],
  "critical care": ["intensive care", "icu"], cardiology: ["heart", "cardiovascular"], electrocardiography: ["ecg", "ekg"],
  pediatrics: ["paediatrics", "child health", "infants", "children"], neonatology: ["newborn", "neonate"],
  "sexually transmitted infections": ["sti", "std"], ophthalmology: ["eye", "vision"],
  "infectious disease": ["infection"], "emergency medicine": ["emergency care", "acute care"]
};
const casebooks = new Set(["100-cases-clinical-medicine", "100-cases-surgery", "case-files-critical-care"]);
const reviews = new Set(["anesthesiology-examination", "brs-gross-anatomy", "first-aid-qa-step1", "ali-dermatology-board-review", "pathoma-pathology", "lippincott-biochemistry", "levinson-medical-microbiology", "road-map-emergency-medicine"]);

export const bookCatalog: readonly BookMetadata[] = catalogueEntries.map((book) => ({
  ...book,
  keywords: [...new Set(book.specialties.flatMap((specialty) => [specialty, ...(aliases[specialty] ?? [])]))].sort(),
  sourceType: book.verification === "filename-only" ? "unknown" : casebooks.has(book.bookId) ? "casebook" : reviews.has(book.bookId) ? "review" : "textbook"
}));

export const metadataVersion = "1";
export const metadataFields = ["book_id", "specialties", "keywords", "population_scope", "source_type", "metadata_version", "metadata_status"] as const;

export function indexedMetadata(book: BookMetadata) {
  return {
    book_id: book.bookId, specialties: book.specialties, keywords: book.keywords,
    population_scope: book.populationScope, source_type: book.sourceType,
    metadata_version: metadataVersion, metadata_status: "reviewed"
  };
}

export function normalizeBookTitle(title: string): string {
  return title.normalize("NFKC").toLowerCase().trim().replace(/\.pdf$/i, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const booksByTitle = new Map(bookCatalog.map((book) => [normalizeBookTitle(book.filename), book]));

export function bookMetadata(title: string): BookMetadata | undefined {
  return booksByTitle.get(normalizeBookTitle(title));
}
