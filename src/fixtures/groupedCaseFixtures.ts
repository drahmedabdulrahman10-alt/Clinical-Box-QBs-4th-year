/**
 * DEV-ONLY test fixtures for verifying Grouped Case rendering, counts, filtering,
 * search, Review Hub, Exam Mode, deep links, and legacy progress migration.
 *
 * Lives strictly outside `public/data/` so production question banks are never modified.
 * Only loaded when running Vite dev server with `?fixture=grouped_cases`.
 */

const PARENT_LAB_CHART_SVG = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="170" viewBox="0 0 520 170">
    <rect width="520" height="170" rx="12" fill="#F1F5F9" stroke="#CBD5E1"/>
    <text x="20" y="30" font-family="sans-serif" font-size="14" font-weight="bold" fill="#092A4E">Fixture Lab Panel — Anterior Pituitary Axis (Case Q25)</text>
    <rect x="20" y="48" width="150" height="44" rx="8" fill="#FFFFFF" stroke="#CBD5E1"/>
    <text x="32" y="67" font-family="sans-serif" font-size="11" fill="#4E6780">IGF-1 (ng/mL)</text>
    <text x="32" y="84" font-family="sans-serif" font-size="14" font-weight="bold" fill="#DC2626">640 HIGH</text>
    <rect x="185" y="48" width="150" height="44" rx="8" fill="#FFFFFF" stroke="#CBD5E1"/>
    <text x="197" y="67" font-family="sans-serif" font-size="11" fill="#4E6780">Serum Prolactin</text>
    <text x="197" y="84" font-family="sans-serif" font-size="14" font-weight="bold" fill="#D97706">98 ng/mL</text>
    <rect x="350" y="48" width="150" height="44" rx="8" fill="#FFFFFF" stroke="#CBD5E1"/>
    <text x="362" y="67" font-family="sans-serif" font-size="11" fill="#4E6780">Fasting Glucose</text>
    <text x="362" y="84" font-family="sans-serif" font-size="14" font-weight="bold" fill="#DC2626">188 mg/dL</text>
    <text x="20" y="128" font-family="sans-serif" font-size="12" fill="#3D5671">OGTT GH nadir: 4.6 ng/mL (fails to suppress &lt; 1 ng/mL)</text>
    <text x="20" y="150" font-family="sans-serif" font-size="11" fill="#4E6780">Offline SVG fixture graphic — parent case media test</text>
  </svg>`
)}`;

const SUB_MRI_DIAGRAM_SVG = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="460" height="150" viewBox="0 0 460 150">
    <rect width="460" height="150" rx="12" fill="#0C1F38" stroke="#2A466B"/>
    <text x="20" y="28" font-family="sans-serif" font-size="13" font-weight="bold" fill="#F8FAFC">Fixture Sellar MRI Schematic (Sub-question C)</text>
    <ellipse cx="230" cy="84" rx="85" ry="42" fill="#112947" stroke="#3B82F6" stroke-width="2"/>
    <circle cx="230" cy="86" r="24" fill="#DC2626" fill-opacity="0.7" stroke="#FCA5A5" stroke-width="1.5"/>
    <path d="M165 56 Q230 34 295 56" fill="none" stroke="#10B981" stroke-width="3"/>
    <text x="230" y="90" text-anchor="middle" font-family="sans-serif" font-size="10" font-weight="bold" fill="#FFFFFF">1.8 cm</text>
    <text x="315" y="54" font-family="sans-serif" font-size="10" fill="#10B981">Optic chiasm</text>
    <text x="20" y="138" font-family="sans-serif" font-size="10.5" fill="#8CA2BA">Offline SVG fixture graphic — sub-question image test</text>
  </svg>`
)}`;

/**
 * 1) 6-MCQ Grouped Case matching Pituitary Disorders Q23 example from the prompt.
 */
export const FIXTURE_PITUITARY_6_MCQ_CASE = {
  id: 'q-fixture-pituitary-23',
  type: 'case',
  section: 'case',
  lectureId: 'im_lec_5',
  number: 24,
  stem: 'A 48-year-old man with hypertension and diabetes comes to the office because he has daytime somnolence and his wife complains that he snores. Shoe, hat, and ring size started increasing over the last 1 to 2 years. He also has body odor and erectile dysfunction. Medications: lisinopril, metformin. Examination: soft, sweaty, mushy handshake; large nose, lips, and jaw; teeth widely spaced; cardiovascular 3/6 pansystolic murmur radiating to axilla. HbA1c 8%.',
  source_tags: ['Midterm GD', 'Endo & Rheum Collective'],
  display_source: 'GD',
  repeated: false,
  sub_questions: [
    {
      id: 'q-fixture-pituitary-23-a',
      type: 'mcq',
      question: 'What is the best initial test?',
      options: [
        { label: 'A', text: 'Insulin-like growth factor (IGF)' },
        { label: 'B', text: 'GH' },
        { label: 'C', text: 'MRI head' },
        { label: 'D', text: 'Glucose suppression test' },
      ],
      correct_answer: 'A',
      explanation: 'Best initial test is IGF-1; MRI only after biochemical confirmation.',
    },
    {
      id: 'q-fixture-pituitary-23-b',
      type: 'mcq',
      question: 'When is GH release maximal?',
      options: [
        { label: 'A', text: 'On waking' },
        { label: 'B', text: '30 minutes before waking' },
        { label: 'C', text: 'Middle of the night' },
        { label: 'D', text: 'Before sleep' },
      ],
      correct_answer: 'C',
      explanation: 'Deep slow-wave sleep during the middle of the night stimulates maximal GH secretion.',
    },
    {
      id: 'q-fixture-pituitary-23-c',
      type: 'mcq',
      question: 'If GH is an anti-insulin that raises glucose and free fatty acid levels, what is insulin-like about IGF-1?',
      options: [
        { label: 'A', text: 'Effect on hormone-sensitive lipase' },
        { label: 'B', text: 'Effect on protein synthesis' },
        { label: 'C', text: 'Effect on lipids' },
      ],
      correct_answer: 'B',
      explanation: 'IGF-1 mimics insulin by promoting amino acid uptake and protein synthesis.',
    },
    {
      id: 'q-fixture-pituitary-23-d',
      type: 'mcq',
      question: 'What is the mechanism of the carpal tunnel syndrome in this patient?',
      options: [
        { label: 'A', text: 'Abnormal protein growth in the canal' },
        { label: 'B', text: 'Sodium alteration' },
        { label: 'C', text: 'Potassium alteration' },
      ],
      correct_answer: 'A',
      explanation: 'Soft-tissue and protein expansion in the carpal canal compresses the median nerve.',
    },
    {
      id: 'q-fixture-pituitary-23-e',
      type: 'mcq',
      question: 'What cancer should you screen the patient for?',
      options: [
        { label: 'A', text: 'Colon' },
        { label: 'B', text: 'Lung' },
        { label: 'C', text: 'Prostate' },
        { label: 'D', text: 'Gastric' },
      ],
      correct_answer: 'A',
      explanation: 'Acromegaly increases colonic polyps and colorectal cancer risk, warranting screening colonoscopy.',
    },
    {
      id: 'q-fixture-pituitary-23-f',
      type: 'mcq',
      question: 'Which of the following will most likely resolve after removing the pituitary gland?',
      options: [
        { label: 'A', text: 'Hyperlipidemia' },
        { label: 'B', text: 'Carpal tunnel' },
        { label: 'C', text: 'Cardiomyopathy' },
        { label: 'D', text: 'Joint abnormality' },
      ],
      correct_answer: 'A',
      explanation: 'Metabolic changes such as hyperlipidemia improve as GH falls, whereas bony/structural changes often persist.',
    },
  ],
};

/**
 * 2) Mixed MCQ + Written Grouped Case with parent image, sub-question image,
 * 5-option MCQ, display_source/repeated inheritance and sub-question overrides.
 */
export const FIXTURE_MIXED_CASE = {
  id: 'q-fixture-mixed-25',
  type: 'case',
  section: 'case',
  lectureId: 'im_lec_5',
  number: 25,
  stem: 'A 39-year-old woman presents with bitemporal hemianopsia, worsening morning headaches, galactorrhea, and progressive coarsening of facial features. Labs show elevated IGF-1 and mildly elevated prolactin. Review the attached lab panel.',
  source_tags: ['Final 62', 'Endo & Rheum Collective'],
  display_source: 'GD',
  repeated: true,
  image: PARENT_LAB_CHART_SVG,
  sub_questions: [
    {
      id: 'q-fixture-mixed-25-a',
      type: 'mcq',
      question: 'Which visual pathway structure is most likely compressed? (5 options, inherits GD & repeated)',
      options: [
        { label: 'A', text: 'Left optic nerve' },
        { label: 'B', text: 'Optic chiasm' },
        { label: 'C', text: 'Left optic tract' },
        { label: 'D', text: 'Right Meyer loop' },
        { label: 'E', text: 'Occipital cortex' },
      ],
      correct_answer: 'B',
      explanation: 'Suprasellar extension compresses crossing nasal fibers in the optic chiasm causing bitemporal hemianopsia.',
    },
    {
      id: 'q-fixture-mixed-25-b',
      type: 'written',
      question: 'Explain why prolactin is mildly elevated (98 ng/mL) in this GH-secreting macroadenoma.',
      display_source: 'Final 62',
      repeated: false,
      model_answer: 'Either pituitary stalk compression (interrupting hypothalamic dopamine inhibition — stalk effect) or co-secretion of GH and prolactin by a mammosomatotroph adenoma.',
    },
    {
      id: 'q-fixture-mixed-25-c',
      type: 'mcq',
      question: 'Based on the attached sellar MRI schematic, what is the first-line definitive treatment?',
      image: SUB_MRI_DIAGRAM_SVG,
      options: [
        { label: 'A', text: 'Transsphenoidal surgical resection' },
        { label: 'B', text: 'Stereotactic radiosurgery alone' },
        { label: 'C', text: 'Oral bromocriptine monotherapy' },
        { label: 'D', text: 'Observation with annual MRI' },
      ],
      correct_answer: 'A',
      explanation: 'Transsphenoidal surgery is first-line definitive therapy for GH-secreting macroadenomas, especially with visual field compromise.',
    },
    {
      id: 'q-fixture-mixed-25-d',
      type: 'written',
      question: 'Name two medical therapies used if remission is not achieved after surgery.',
      model_answer: '1. Somatostatin analogs (e.g., octreotide, lanreotide)\n2. GH receptor antagonist (pegvisomant)\n3. Dopamine agonist (cabergoline) in selected mild cases.',
    },
  ],
};

/**
 * 3) Legacy `type: "case"` fixture with string `sub_questions` and a single `model_answer`.
 */
export const FIXTURE_LEGACY_STRING_CASE = {
  id: 'q-fixture-legacy-26',
  type: 'case',
  section: 'case',
  lectureId: 'im_lec_5',
  number: 26,
  stem: 'A 32-year-old woman presents with polyuria (6 L/day), polydipsia, and serum sodium of 149 mEq/L. Urine osmolality is 110 mOsm/kg. After desmopressin administration, urine osmolality rises to 520 mOsm/kg.',
  display_source: 'GD',
  repeated: false,
  sub_questions: [
    'What is the most likely diagnosis?',
    'List two important etiologies to investigate.',
    'Outline the acute and long-term management.',
  ],
  model_answer: 'A. Central (neurogenic) diabetes insipidus — urine osmolality doubles/rises >50% after DDAVP.\nB. Pituitary/hypothalamic tumors (craniopharyngioma, macroadenoma), head trauma, neurosurgery, infiltrative disease (sarcoidosis, Langerhans cell histiocytosis).\nC. Restore free water carefully (avoid rapid Na drop); initiate intranasal or oral desmopressin (DDAVP) and obtain pituitary MRI.',
};

export const GROUPED_CASE_IM_FIXTURES = [
  FIXTURE_PITUITARY_6_MCQ_CASE,
  FIXTURE_MIXED_CASE,
  FIXTURE_LEGACY_STRING_CASE,
];
