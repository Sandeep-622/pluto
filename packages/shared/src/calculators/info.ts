/** Side-panel text per tool: description, how to use, output ranges, when to use, cautions. */
export type ToolInfo = { about: string; how: string; ranges: string[]; when: string; cautions?: string };

const i = (about: string, how: string, ranges: string[], when: string, cautions?: string): ToolInfo => ({ about, how, ranges, when, cautions });

export const TOOL_INFO: Record<string, ToolInfo> = {
  "bmi-bsa": i("BMI (Body Mass Index) estimates body fat from weight and height; BSA (Body Surface Area, Mosteller/DuBois) is used for drug dosing, fluids and indexing cardiac/renal values.",
    "Enter weight in kg and height in cm.",
    ["Adults: < 18.5 underweight · 18.5–24.9 normal · 25–29.9 overweight · ≥ 30 obesity (I 30–34.9, II 35–39.9, III ≥ 40)", "Children 2–19 y: < 5th percentile underweight · 5th–< 85th healthy · 85th–< 95th overweight · ≥ 95th obesity", "Typical BSA: newborn ≈ 0.25 m², 10 y ≈ 1.1 m², adult ≈ 1.7–1.9 m²"],
    "Growth and nutrition screening; chemotherapy and other BSA-based dosing.",
    "In children, interpret BMI as a percentile for age and sex, not by adult cut-offs. BMI does not distinguish muscle from fat."),
  "pregnancy-due-dates": i("Estimates the EDD (Estimated Date of Delivery) and current GA (Gestational Age) by Naegele's rule (LMP, Last Menstrual Period + 280 days), conception date, known GA or IVF (In Vitro Fertilisation) transfer date.",
    "Pick a method and enter the date; add cycle length for LMP dating or embryo age for IVF.",
    ["1st trimester: < 14 w", "2nd trimester: 14–27 w", "3rd trimester: ≥ 28 w", "Term: 37–41+6 w · post-term ≥ 42 w"],
    "Pregnancy dating, antenatal visit planning, interpreting neonatal gestational age.",
    "First-trimester ultrasound (CRL) overrides LMP dating when they differ by more than 5–7 days."),
  "calcium-correction": i("Corrects total serum calcium for abnormal albumin (Payne formula: Ca + 0.8 × (4 − albumin)), because about 40% of calcium is protein-bound.",
    "Enter total calcium (mg/dL) and albumin (g/dL).",
    ["< 8.5 mg/dL: hypocalcaemia", "8.5–10.5 mg/dL: normal", "> 10.5 mg/dL: hypercalcaemia"],
    "Hypo- or hyperalbuminaemia when ionised calcium is not available.",
    "Unreliable in critical illness, CKD, acid–base disturbance and neonates; measure ionised calcium instead."),
  "ideal-body-weight": i("IBW (Ideal Body Weight, Devine formula) and ABW (Adjusted Body Weight = IBW + 0.4 × (actual − IBW)) for dosing and ventilator settings.",
    "Enter sex, height and actual weight.",
    ["Actual weight < IBW: dose on actual weight", "Actual ≈ 100–120% of IBW: use IBW", "> 120% of IBW (obesity): use ABW for many drugs"],
    "Drug dosing in obese adolescents; tidal volume calculation.",
    "Devine is only valid for height ≥ 152.4 cm (5 ft). For younger children use the BMI-50th-percentile weight for height."),
  "centor-mcisaac": i("Centor (Modified/McIsaac) score estimates the probability of GAS (Group A Streptococcal) pharyngitis from four signs plus an age adjustment.",
    "Mark each criterion; age adds +1 (3–14 y) or −1 (≥ 45 y).",
    ["≤ 0: ≈ 1–2.5% — no test, no antibiotics", "1: ≈ 5–10% — no test, no antibiotics", "2–3: ≈ 11–35% — rapid antigen test / culture", "≥ 4: ≈ 51–53% — test, treat if positive"],
    "Sore throat in children ≥ 3 years and adults.",
    "Not validated under 3 years. In children, confirm with a test before antibiotics."),
  "maintenance-fluids": i("Holliday-Segar (4-2-1) rule calculates hourly and daily maintenance fluid requirements by weight.",
    "Enter weight in kg.",
    ["First 10 kg: 4 mL/kg/h (100 mL/kg/day)", "Next 10 kg: 2 mL/kg/h (50 mL/kg/day)", "Each kg above 20: 1 mL/kg/h (20 mL/kg/day)"],
    "Children on IV fluids who cannot take oral intake.",
    "Use isotonic fluids (AAP 2018). Reduce in SIADH, heart or renal failure; add deficits and ongoing losses separately."),
  "sodium-hyperglycemia": i("Corrects measured sodium for hyperglycaemia, which pulls water into the plasma and lowers Na (Katz 1.6, Hillier 2.4 mEq/L per 100 mg/dL glucose above 100).",
    "Enter serum sodium and glucose.",
    ["Corrected Na < 135: true hyponatraemia", "135–145: normal", "> 145: hypernatraemia (free-water deficit)"],
    "DKA (Diabetic Ketoacidosis) and hyperosmolar states.",
    "No correction when glucose ≤ 100 mg/dL. A falling corrected Na during DKA treatment raises cerebral oedema risk."),
  "steroid-conversion": i("Converts doses between glucocorticoids by anti-inflammatory potency (e.g. prednisone 5 mg ≈ hydrocortisone 20 mg ≈ dexamethasone 0.75 mg).",
    "Enter the current dose, the drug you are converting from and the drug to.",
    ["Hydrocortisone 20 · Prednisone/Prednisolone 5 · Methylprednisolone 4 · Triamcinolone 4 · Dexamethasone 0.75 · Betamethasone 0.6 mg (equivalent)"],
    "Switching steroids, oral ↔ IV, stress dosing.",
    "Mineralocorticoid activity and half-life differ; equivalents are approximate."),
  "pecarn-head": i("PECARN (Pediatric Emergency Care Applied Research Network) rule identifies children at very low risk of ciTBI (clinically important Traumatic Brain Injury) after head trauma so CT can be avoided.",
    "Pick the age group (< 2 y or ≥ 2 y), then mark each finding.",
    ["High-risk finding (GCS < 15, altered mental status, palpable/basilar skull fracture): CT recommended, ≈ 4.3–4.4% ciTBI", "Intermediate finding: observation vs CT, ≈ 0.9%", "None: CT not recommended, < 0.02% (< 2 y) / < 0.05% (≥ 2 y)"],
    "Minor blunt head trauma within 24 h, GCS 14–15.",
    "Not for penetrating trauma, known brain tumour, bleeding disorder, VP shunt or suspected abuse."),
  "alvarado": i("Alvarado (MANTRELS) score estimates the likelihood of acute appendicitis from symptoms, signs and the white cell count.",
    "Mark each item; tenderness in RLQ and leucocytosis score 2.",
    ["1–4: appendicitis unlikely", "5–6: possible — observe / imaging", "7–8: probable", "9–10: very probable — surgical review"],
    "Abdominal pain suspicious for appendicitis.",
    "Less accurate in young children; the PAS was designed for paediatrics."),
  "feverpain": i("FeverPAIN (Fever, Purulence, Attend rapidly ≤ 3 days, Inflamed tonsils, No cough/coryza) predicts streptococcal infection and guides antibiotic use.",
    "Mark each of the five criteria (1 point each).",
    ["0–1: ≈ 13–18% strep — no antibiotics", "2–3: ≈ 34–40% — delayed / back-up prescription", "4–5: ≈ 62–65% — immediate antibiotic or delayed"],
    "Acute sore throat, age ≥ 3 years (NICE).",
    "Use clinical judgement for systemically unwell or immunocompromised patients."),
  "sodium-correction-rate": i("Adrogué–Madias formula predicts the change in serum sodium per 1 L of a chosen infusate, using total body water.",
    "Enter serum Na, weight, the infusate (Na and K content) and the target change.",
    ["Safe limit: hyponatraemia 8–10 mEq/L, hypernatraemia 10–12 mEq/L in 24 h", "Chronic hyponatraemia: aim ≤ 8 mEq/L per day in high-risk patients"],
    "Planning IV therapy for hypo- or hypernatraemia.",
    "Overly fast correction causes osmotic demyelination (hyponatraemia) or cerebral oedema (hypernatraemia). Recheck Na every 2–4 h."),
  "eag": i("eAG (Estimated Average Glucose) converts HbA1c (glycated haemoglobin) to the average glucose of the last 2–3 months (ADAG: 28.7 × A1c − 46.7).",
    "Enter HbA1c (%).",
    ["< 5.7%: normal", "5.7–6.4%: prediabetes", "≥ 6.5%: diabetes", "Paediatric type 1 target: < 7%"],
    "Explaining HbA1c to families; diabetes follow-up.",
    "Misleading in anaemia, haemoglobinopathies, recent transfusion and high red-cell turnover."),
  "urine-output": i("Urine output in mL/kg/h and fluid balance; used to detect oliguria, AKI (Acute Kidney Injury) and polyuria.",
    "Enter urine volume, hours collected, weight and intake.",
    ["< 0.5 mL/kg/h (< 1 in infants): oliguria", "1–3 mL/kg/h: normal for children", "> 3–4 mL/kg/h: polyuria"],
    "Ward and ICU monitoring, nephrotoxic drugs, dehydration.",
    "Needs an accurate collection time; weigh nappies (1 g ≈ 1 mL)."),
  "ckid-u25": i("CKiD U25 (Chronic Kidney Disease in Children, Under 25) equations estimate GFR (Glomerular Filtration Rate) from creatinine and/or cystatin C with age- and sex-specific constants.",
    "Enter age, sex, height and creatinine; add cystatin C for the combined estimate.",
    ["G1 ≥ 90 · G2 60–89 · G3a 45–59 · G3b 30–44 · G4 15–29 · G5 < 15 mL/min/1.73 m²"],
    "Children and young adults aged 1–25 with known or suspected CKD.",
    "Not valid in AKI or unstable creatinine; extremes of muscle mass skew creatinine results."),
  "aap-hypertension": i("AAP (American Academy of Pediatrics) 2017 guideline classifies blood pressure in children by percentile (1–12 y) or fixed thresholds (≥ 13 y).",
    "Pick the age group and the BP percentile or enter systolic/diastolic.",
    ["Normal: < 90th (≥ 13 y: < 120/< 80)", "Elevated: 90th–< 95th (≥ 13 y: 120–129/< 80)", "Stage 1: ≥ 95th–< 95th + 12 (≥ 13 y: 130–139/80–89)", "Stage 2: ≥ 95th + 12 (≥ 13 y: ≥ 140/90)"],
    "BP screening from age 3, or earlier with risk factors.",
    "Confirm with repeated auscultatory readings at separate visits and ABPM (Ambulatory BP Monitoring) when needed."),
  "pas-appendicitis": i("PAS (Pediatric Appendicitis Score, Samuel) estimates appendicitis risk in children.",
    "Mark each item; cough/hop/percussion tenderness and RLQ tenderness score 2.",
    ["≤ 3: low risk — consider discharge", "4–6: intermediate — ultrasound / observation", "≥ 7: high risk — surgical consult"],
    "Children 3–18 years with abdominal pain.",
    "Use with imaging and clinical review; not a stand-alone diagnosis."),
  "dutch-fh": i("DLCN (Dutch Lipid Clinic Network) criteria score the likelihood of FH (Familial Hypercholesterolaemia) from family history, clinical history, signs, LDL-C and DNA.",
    "Mark the highest-scoring item in each group and the LDL-C band.",
    ["> 8: definite FH", "6–8: probable", "3–5: possible", "< 3: unlikely"],
    "Raised LDL-C or premature cardiovascular disease in the family.",
    "Designed for adults; for children use LDL-C thresholds and family history (e.g. Simon Broome / MEDPED)."),
  "air-score": i("AIR (Appendicitis Inflammatory Response) score uses symptoms, CRP and WBC to stratify appendicitis risk.",
    "Pick each item's grade.",
    ["0–4: low probability — outpatient follow-up", "5–8: indeterminate — observe / imaging", "9–12: high probability — surgery"],
    "Suspected appendicitis in children and adults.",
    "Inflammatory markers may be normal early in the illness."),
  "bedside-schwartz": i("Bedside Schwartz (2009) equation estimates GFR in children: 0.413 × height (cm) / serum creatinine (mg/dL).",
    "Enter height and creatinine.",
    ["G1 ≥ 90 · G2 60–89 · G3a 45–59 · G3b 30–44 · G4 15–29 · G5 < 15 mL/min/1.73 m²"],
    "Children 1–16 years with CKD; drug dosing.",
    "Needs enzymatic (IDMS) creatinine; not for AKI or unstable kidney function."),
  "pews": i("PEWS (Pediatric Early Warning Score) tracks behaviour, cardiovascular and respiratory status to detect clinical deterioration on the ward.",
    "Score each domain 0–3 (add points for nebulisers or persistent vomiting where used).",
    ["0–2: routine observations", "3: increase observation frequency", "4: notify physician", "≥ 5 or any single 3: urgent review / rapid response"],
    "Hospitalised children, at each set of observations.",
    "Local escalation thresholds vary; trend over time matters more than one score."),
  "dsm5-mdd": i("DSM-5 (Diagnostic and Statistical Manual of Mental Disorders, 5th ed.) criteria for MDD (Major Depressive Disorder).",
    "Mark the A-symptoms present for ≥ 2 weeks, then criteria B–E.",
    ["Meets criteria: ≥ 5 of 9 A-symptoms including depressed/irritable mood or anhedonia, plus B–E", "Not met: fewer symptoms or B–E not satisfied"],
    "Adolescents with low mood, irritability or loss of interest.",
    "In children mood may be irritable rather than sad. Any suicidal ideation needs immediate safety assessment."),
  "westley-croup": i("Westley score grades croup (laryngotracheobronchitis) severity from stridor, retractions, air entry, cyanosis and consciousness.",
    "Pick each item's grade.",
    ["≤ 2: mild — oral dexamethasone, discharge", "3–7: moderate — dexamethasone ± nebulised adrenaline", "8–11: severe — adrenaline, admission", "≥ 12: impending respiratory failure"],
    "Children with barking cough and stridor.",
    "Keep the child calm; agitation worsens obstruction. Consider other causes (epiglottitis, foreign body)."),
  "acetaminophen-nac": i("Rumack–Matthew nomogram assesses paracetamol (acetaminophen) toxicity after a single acute ingestion; NAC (N-acetylcysteine) doses by regimen.",
    "Enter time since ingestion, serum level and weight; choose the NAC regimen.",
    ["Level above the 150 mg/L treatment line at 4 h (US): give NAC", "UK: treat above the 100-line", "Below the line: NAC usually not needed"],
    "Single acute ingestion with known time, 4–24 h after.",
    "Not valid < 4 h, for staggered or chronic ingestion, or unknown time: treat if doubt. Weight capped at 100 kg in most regimens."),
  "apgar": i("APGAR (Appearance, Pulse, Grimace, Activity, Respiration) score summarises a newborn's condition after birth.",
    "Score each of the five signs 0–2 at 1 and 5 minutes (repeat every 5 min if < 7).",
    ["7–10: reassuring", "4–6: moderately abnormal", "0–3: low — needs resuscitation"],
    "Every newborn at 1 and 5 minutes.",
    "Do not delay resuscitation to calculate the score; it does not predict long-term outcome alone."),
  "api": i("API (Asthma Predictive Index, Castro-Rodríguez) predicts which wheezing toddlers will have asthma at school age.",
    "Requires ≥ 4 wheezing episodes per year; then mark major and minor criteria.",
    ["Positive: ≥ 1 major (parent asthma, eczema) or ≥ 2 minor (allergic rhinitis, wheeze without colds, eosinophils ≥ 4%) — 4–10× higher odds", "Negative: ≈ 95% will not develop asthma"],
    "Children ≤ 3 years with recurrent wheeze.",
    "Better at ruling out than ruling in asthma."),
  "bacterial-meningitis-score": i("BMS (Bacterial Meningitis Score) identifies children with CSF (Cerebrospinal Fluid) pleocytosis at very low risk of bacterial meningitis.",
    "Mark each finding; CSF Gram stain positive scores 2.",
    ["0: very low risk (NPV ≈ 99.9%) — consider outpatient care", "≥ 1: not very low risk — treat as bacterial meningitis", "≥ 2: high risk"],
    "Age > 2 months with CSF WBC ≥ 10 cells/µL.",
    "Not for critically ill children, prior antibiotics, VP shunt, recent neurosurgery or immunosuppression."),
  "basal-energy": i("BEE (Basal Energy Expenditure, Harris-Benedict) estimates resting calorie needs; activity and stress factors give total requirements.",
    "Enter sex, weight, height and age; add activity/stress factors if needed.",
    ["Activity factor ≈ 1.2 (bed) – 1.3 (ambulant)", "Stress factor ≈ 1.0 (none) – 2.0 (burns)"],
    "Nutritional planning in older children and adolescents.",
    "Harris-Benedict was derived in adults; in children prefer Schofield or WHO equations, or indirect calorimetry."),
  "bops": i("BOPS (Behavioral Observational Pain Scale) rates post-operative pain from facial expression, verbalisation and body position.",
    "Score each of the three items 0–2.",
    ["0–2: minimal pain", "≥ 3: analgesia indicated", "Maximum 6"],
    "Post-operative children aged 1–7 years.",
    "Behaviour can be altered by sedation or fear; reassess after analgesia."),
  "bishop": i("Bishop score assesses cervical readiness for induction of labour (dilation, effacement, station, consistency, position).",
    "Pick each item's grade.",
    ["≥ 8: favourable cervix — induction likely to succeed", "6–7: intermediate", "≤ 5: unfavourable — cervical ripening needed"],
    "Before induction of labour.",
    "Examination findings vary between examiners."),
  "brue": i("BRUE (Brief Resolved Unexplained Event) criteria identify lower-risk infants after a sudden, brief, resolved episode.",
    "Mark each lower-risk criterion.",
    ["All criteria met: lower risk — education, brief observation, minimal testing", "Any not met: higher risk — further evaluation"],
    "Infants < 1 year after a brief resolved event.",
    "Requires a normal history and examination; not for events with an explanation (e.g. reflux, seizure)."),
  "catch": i("CATCH (Canadian Assessment of Tomography for Childhood Head injury) rule identifies children who need CT after minor head injury.",
    "Mark high-risk and medium-risk findings.",
    ["High risk: CT — risk of neurosurgical intervention", "Medium risk: CT — risk of brain injury on CT", "None: CT not required"],
    "Children 0–16 years with minor head injury (LOC, amnesia, disorientation, vomiting or irritability).",
    "Not for penetrating injury, abuse, bleeding disorders or GCS < 13."),
  "cheops": i("CHEOPS (Children's Hospital of Eastern Ontario Pain Scale) measures post-operative pain from cry, face, verbal, torso, touch and legs.",
    "Pick each of the six items.",
    ["4–6: no pain", "≥ 7: pain — give analgesia", "Maximum 13"],
    "Children 1–7 years after surgery.",
    "Less reliable in infants and children with cognitive impairment."),
  "acep-fever-under-2": i("ACEP (American College of Emergency Physicians) clinical policy for well-appearing febrile children < 2 years without a source.",
    "Pick the age band and mark the relevant risks.",
    ["< 1 month: full evaluation", "1–3 months: risk stratification with low-risk criteria / procalcitonin", "3–24 months: targeted testing (urine for UTI risk)"],
    "Well-appearing febrile infants and children < 2 years in the ED.",
    "Ill-appearing children need full evaluation regardless."),
  "capd": i("CAPD (Cornell Assessment of Pediatric Delirium) screens PICU children for delirium using eight observations.",
    "Score each item 0–4 by observation over the shift.",
    ["≥ 9: delirium likely", "< 9: delirium unlikely", "Maximum 32"],
    "Children in intensive care, once per shift.",
    "Assess when RASS ≥ −3; developmental anchor points help in infants."),
  "dhaka": i("DHAKA (Dehydration: Assessing Kids Accurately) score classifies dehydration in children with diarrhoea.",
    "Pick each of the four signs.",
    ["0–1: no dehydration — WHO Plan A", "2–3: some dehydration — Plan B (ORS)", "≥ 4: severe dehydration — Plan C (IV)"],
    "Children < 5 years with acute diarrhoea.",
    "Developed in low-resource settings; reassess after rehydration."),
  "idsa-influenza": i("IDSA (Infectious Diseases Society of America) guidance on testing, treating and preventing seasonal influenza, with oseltamivir dosing.",
    "Enter weight (mark if < 1 year) to get the dose.",
    ["≥ 1 y: ≤ 15 kg 30 mg · 15–23 kg 45 mg · 23–40 kg 60 mg · > 40 kg 75 mg twice daily × 5 days", "< 1 y: 3 mg/kg twice daily"],
    "Suspected or confirmed influenza, especially high-risk or hospitalised children.",
    "Start as early as possible; benefit is greatest within 48 h. Adjust for renal impairment."),
  "eat-sleep-console": i("ESC (Eat, Sleep, Console) is a function-based approach to infants with NOWS (Neonatal Opioid Withdrawal Syndrome).",
    "Mark whether the infant can eat, sleep and be consoled.",
    ["All yes: continue current care", "Any no: optimise non-drug care (parent huddle)", "Persists: formal huddle — consider medication"],
    "Opioid-exposed newborns, every 3–4 h.",
    "Focuses on function rather than symptoms; rule out other illness first."),
  "heads-ed": i("HEADS-ED (Home, Education, Activities/peers, Drugs/alcohol, Suicidality, Emotions/behaviour, Discharge resources) screens youth mental-health needs.",
    "Score each of the seven domains 0–2.",
    ["Domain score 1–2: needs attention / action", "Suicidality 2 or total ≥ 8: consider urgent psychiatric consult"],
    "Children and adolescents with mental-health concerns in ED or clinic.",
    "A screen, not a diagnosis; follow with full assessment."),
  "heaven": i("HEAVEN (Hirsutism/face, Edentulous, Abnormal anatomy, Vomit/blood, Exsanguination, Neck mobility) predicts difficult airway management.",
    "Mark each criterion present.",
    ["0: lower difficulty", "Each criterion present lowers first-pass success; ≥ 1 prepare for difficult airway"],
    "Before emergency intubation.",
    "Validated mainly in adults."),
  "neonatal-bilirubin": i("Hour-specific bilirubin (Bhutani nomogram / AAP 2022 curves) assesses jaundice risk in newborns ≥ 35 weeks.",
    "Plot total serum bilirubin against age in hours on the nomogram.",
    ["High-risk zone (> 95th percentile)", "High-intermediate (75th–95th)", "Low-intermediate (40th–75th)", "Low risk (< 40th)"],
    "Jaundiced newborns ≥ 35 weeks and pre-discharge screening.",
    "Use AAP 2022 phototherapy thresholds and neurotoxicity risk factors to decide treatment."),
  "immunization-schedule": i("Shows the vaccines due at a child's age based on the CDC (Centers for Disease Control) schedule.",
    "Pick the child's age.",
    ["Lists vaccines due at that visit"],
    "Routine well-child visits and catch-up planning.",
    "Check current local schedules and catch-up tables; product-specific doses vary."),
  "paxlovid": i("Paxlovid (nirmatrelvir + ritonavir) eligibility for COVID-19 in patients at risk of severe disease.",
    "Enter age, weight, eGFR, symptom onset and risk factors.",
    ["Eligible: ≥ 12 y, ≥ 40 kg, ≤ 5 days of symptoms, high risk", "eGFR ≥ 60: 300/100 mg BID", "eGFR 30–59: 150/100 mg BID × 5 days", "eGFR < 30 or severe hepatic impairment: not recommended"],
    "Mild–moderate COVID-19 with risk factors.",
    "Ritonavir has many serious drug interactions — check every medicine."),
  "infant-scalp-score": i("Infant Scalp Score predicts skull fracture / intracranial injury in infants with a scalp haematoma.",
    "Pick age, haematoma size and location.",
    ["0–3: lower risk", "≥ 4: higher risk — consider imaging"],
    "Infants ≤ 2 years with minor head trauma and isolated scalp haematoma.",
    "Use with PECARN; consider abuse in non-mobile infants."),
  "insulin-sensitivity": i("ISF (Insulin Sensitivity Factor, the 1800/1500 rule) estimates how much one unit of rapid insulin lowers glucose.",
    "Enter total daily insulin dose; add current and target glucose for the correction dose.",
    ["Higher ISF = more insulin-sensitive", "Correction dose = (current − target) / ISF"],
    "Setting correction doses in type 1 diabetes.",
    "Children may need 1800–2000 rules; individualise and review with the diabetes team."),
  "kawasaki": i("AHA (American Heart Association) criteria for classic and incomplete Kawasaki disease, a vasculitis that can cause coronary artery aneurysms.",
    "Pick fever duration, mark principal features, coronary findings and supportive labs.",
    ["Classic: fever ≥ 5 days + ≥ 4 of 5 principal features", "Incomplete: fever ≥ 5 days + 2–3 features + CRP ≥ 3 / ESR ≥ 40 with ≥ 3 lab findings or positive echo", "Not met: other diagnosis likely"],
    "Children with prolonged fever and mucocutaneous signs.",
    "Infants may have few features; consider KD with fever ≥ 7 days unexplained. Treat with IVIG within 10 days."),
  "kocher": i("Kocher criteria distinguish septic arthritis from transient synovitis of the hip in children.",
    "Mark each of the four criteria.",
    ["0: < 0.2%", "1: 3%", "2: 40%", "3: 93%", "4: 99.6% probability of septic arthritis"],
    "Child with an acutely painful hip / limp.",
    "Lower performance in some validation studies; CRP > 2 mg/dL (Caird) improves accuracy."),
  "lansky": i("Lansky Play-Performance Scale rates a child's functional status by play activity (0–100).",
    "Choose the description that best fits the child.",
    ["80–100: mild / no restriction", "50–70: moderate restriction", "≤ 40: severe restriction"],
    "Children 1–16 years with cancer or chronic illness; trial eligibility.",
    "Parent-reported; use Karnofsky for ≥ 16 years."),
  "mapi": i("mAPI (Modified Asthma Predictive Index) predicts persistent asthma in young children with recurrent wheeze.",
    "Requires ≥ 4 wheezing episodes; mark major and minor criteria.",
    ["Positive: ≥ 1 major (parent asthma, eczema, aeroallergen sensitisation) or ≥ 2 minor (food allergy, wheeze without colds, eosinophils ≥ 4%)", "Negative: asthma unlikely (NPV ≈ 90%)"],
    "Children ≤ 3 years with frequent wheeze.",
    "Better negative than positive predictive value."),
  "finnegan-nas": i("Modified Finnegan score grades NAS (Neonatal Abstinence Syndrome) from CNS, metabolic/vasomotor and GI signs.",
    "Score each sign over the last 3–4 hours.",
    ["< 8: continue monitoring", "≥ 8 three times or ≥ 12 twice: start / increase pharmacotherapy"],
    "Opioid-exposed newborns, every 3–4 hours.",
    "Subjective; train staff. Many centres now use ESC instead."),
  "nedocs": i("NEDOCS (National Emergency Department Overcrowding Scale) quantifies ED crowding.",
    "Enter ED beds, hospital beds, patients, ventilated patients, boarders and waiting times.",
    ["0–20 not busy · 21–60 busy · 61–100 extremely busy · 101–140 overcrowded · 141–180 severely · > 180 dangerously overcrowded"],
    "ED operations monitoring.",
    "An operational tool, not a patient score."),
  "nirudak": i("NIRUDAK (Novel, Innovative Research for Understanding Dehydration in Adults and Kids) models estimate percent dehydration in diarrhoea.",
    "Pick the age model and grade each sign.",
    ["< 3%: no dehydration", "3–9%: some dehydration", "≥ 9%: severe dehydration"],
    "Acute diarrhoea in low-resource settings (validated in Bangladesh).",
    "Reassess frequently during rehydration."),
  "oxygenation-index": i("OI (Oxygenation Index = MAP × FiO₂ × 100 / PaO₂) and OSI (Oxygen Saturation Index, using SpO₂) grade PARDS (Pediatric Acute Respiratory Distress Syndrome) and PPHN.",
    "Enter mean airway pressure, FiO₂ and PaO₂ (or SpO₂ for OSI).",
    ["OI 4–< 8 mild · 8–< 16 moderate · ≥ 16 severe PARDS", "OSI 5–< 7.5 mild · 7.5–< 12.3 moderate · ≥ 12.3 severe", "Neonates: OI > 25 consider iNO, > 40 consider ECMO"],
    "Ventilated children and neonates with hypoxaemia.",
    "OSI only valid when SpO₂ ≤ 97%."),
  "uc-davis-head": i("Palchak (UC Davis) rule identifies children with blunt head trauma at low risk of TBI on CT.",
    "Mark each predictor.",
    ["Any predictor: CT indicated", "None: low risk — CT may be avoided"],
    "Children < 18 years with blunt head trauma.",
    "Largely superseded by PECARN."),
  "paradise": i("Paradise criteria define recurrent throat infection frequency warranting tonsillectomy.",
    "Enter episodes per year over 1–3 years and documentation features.",
    ["≥ 7 episodes in 1 y, ≥ 5/y × 2 y or ≥ 3/y × 3 y with documented features: criteria met", "Otherwise: watchful waiting"],
    "Children with recurrent sore throat.",
    "Each episode needs fever > 38.3 °C, lymphadenopathy, exudate or positive GAS test, documented."),
  "pecarn-iai": i("PECARN IAI (Intra-Abdominal Injury) rule identifies children at very low risk of injury needing intervention after blunt torso trauma.",
    "Mark each finding in order.",
    ["Abdominal wall trauma / GCS < 14: ≈ 5.4%", "Abdominal tenderness: ≈ 1.4%", "Thoracic trauma, pain, decreased breath sounds, vomiting: ≈ 0.4%", "None: ≈ 0.1% — CT generally not needed"],
    "Children < 18 years with blunt torso trauma.",
    "Not for penetrating trauma or pre-existing conditions."),
  "pecarn-febrile-infant": i("PECARN rule identifies febrile infants 8–60 days at low risk of IBI (Invasive Bacterial Infection).",
    "Mark urinalysis, ANC (Absolute Neutrophil Count) and procalcitonin results.",
    ["Low risk: normal UA, ANC ≤ 4,000, PCT ≤ 0.5 ng/mL — may avoid LP", "Not low risk: full evaluation and antibiotics"],
    "Well-appearing febrile infants 8–60 days.",
    "Not for ill-appearing or premature infants or those with prior antibiotics."),
  "pars": i("PARS (Pediatric Asthma Risk Score) predicts asthma by age 7 from early-life factors.",
    "Mark each risk factor.",
    ["0–4: low risk (3–11%)", "5–8: moderate (15–32%)", "9–14: high (40–79%)"],
    "Young children with wheeze or eczema.",
    "Most helpful in mild–moderate risk children."),
  "pediatric-asthma-score": i("PAS (Pediatric Asthma Score) grades acute asthma severity using respiratory rate by age, retractions, dyspnoea, auscultation and SpO₂.",
    "Pick the age band and each item's grade.",
    ["5–7: mild", "8–11: moderate", "12–15: severe"],
    "Children 1–18 years with acute asthma.",
    "Repeat after treatment to track response."),
  "pass": i("PASS (Pediatric Asthma Severity Score) grades exacerbations from wheezing, work of breathing and prolonged expiration.",
    "Score each of the three items 0–2.",
    ["0–1: mild", "2–3: moderate", "4–6: severe"],
    "Children 1–18 years with asthma exacerbation.",
    "Severity bands are not formally validated."),
  "pcdai": i("PCDAI (Pediatric Crohn's Disease Activity Index) measures Crohn's disease activity from symptoms, exam, growth and labs.",
    "Score all 11 items; haematocrit thresholds depend on age and sex.",
    ["< 10: remission", "10–30: mild", "> 30: moderate–severe", "Response: drop ≥ 12.5 points"],
    "Children with Crohn's disease at clinic review.",
    "Needs labs and growth data."),
  "ett-size": i("ETT (Endotracheal Tube) size and depth for children by age formulas (uncuffed (age/4) + 4, cuffed (age/4) + 3.5).",
    "Enter age in years (or neonatal weight).",
    ["Depth at lip ≈ 3 × internal diameter or age/2 + 12 cm", "Neonates: < 1 kg 2.5 · 1–2 kg 3.0 · 2–3 kg 3.0–3.5 · > 3 kg 3.5 mm"],
    "Planning intubation in children.",
    "Always prepare one size up and down; confirm placement with capnography and X-ray."),
  "pgcs": i("pGCS (Pediatric Glasgow Coma Scale) assesses consciousness with age-adapted verbal responses.",
    "Pick eye, verbal and motor responses.",
    ["13–15: mild", "9–12: moderate", "≤ 8: severe — protect the airway"],
    "Children with head injury or altered consciousness.",
    "Sedation, intubation and paralysis limit scoring; report components."),
  "ins-outs": i("Ins and Outs calculates fluid intake, output and net balance per kg.",
    "Enter IV, enteral and other intakes, outputs and weight.",
    ["Positive balance: fluid retention", "Negative balance: fluid loss", "Urine output normal ≈ 1–3 mL/kg/h"],
    "Hospitalised children on fluids.",
    "Include insensible losses (≈ 300–400 mL/m²/day) when relevant."),
  "nexus-ii-peds": i("Pediatric NEXUS II (National Emergency X-Radiography Utilization Study) rule decides need for head CT in blunt trauma.",
    "Mark each criterion.",
    ["Any criterion: CT indicated", "None: low risk — CT may be avoided"],
    "Children with blunt head trauma.",
    "Less specific than PECARN."),
  "pednihss": i("PedNIHSS (Pediatric National Institutes of Health Stroke Scale) quantifies neurological deficit in childhood stroke.",
    "Score all 15 items.",
    ["0: no deficit", "1–4: minor", "5–15: moderate", "16–20: moderate–severe", "21–42: severe"],
    "Children 2–18 years with suspected acute stroke.",
    "Requires training; uncooperative children may score falsely high."),
  "pram": i("PRAM (Pediatric Respiratory Assessment Measure) grades acute asthma from suprasternal retractions, scalene contraction, air entry, wheeze and SpO₂.",
    "Score each item.",
    ["0–3: mild", "4–7: moderate", "8–12: severe"],
    "Children 2–17 years with acute asthma.",
    "Reassess after bronchodilators to guide disposition."),
  "pedsrc": i("PedSRC (Pediatric Surgery Research Collaborative) rule identifies children at very low risk of IAI after blunt abdominal trauma.",
    "Mark each of the five criteria.",
    ["Any positive: not very low risk — consider CT", "All negative: very low risk — CT may be avoided"],
    "Children < 17 years with blunt abdominal trauma.",
    "Requires abdominal exam, chest X-ray and AST/ALT."),
  "pts": i("PTS (Pediatric Trauma Score) grades injury severity for triage from weight, airway, BP, CNS, wounds and fractures.",
    "Pick each of the six items (+2, +1, −1).",
    ["9–12: minor trauma", "6–8: potentially life-threatening", "0–5: life-threatening", "< 0: usually fatal", "≤ 8: transfer to a paediatric trauma centre"],
    "Field and ED triage of injured children.",
    "Trend and clinical gestalt matter."),
  "pucai": i("PUCAI (Pediatric Ulcerative Colitis Activity Index) measures UC activity from symptoms without endoscopy.",
    "Pick each of the six items.",
    ["< 10: remission", "10–34: mild", "35–64: moderate", "≥ 65: severe"],
    "Children with ulcerative colitis; day 3–5 of IV steroids for acute severe colitis.",
    "PUCAI > 45 on day 3 or > 70 on day 5 predicts steroid failure."),
  "peld": i("PELD (Pediatric End-Stage Liver Disease) score predicts 90-day mortality and transplant priority in children < 12.",
    "Enter bilirubin, INR, albumin, age and growth failure.",
    ["Higher score = higher mortality risk and transplant priority", "Typical listing range −10 to > 40"],
    "Children < 12 years with chronic liver disease.",
    "Use MELD for ≥ 12 years."),
  "rebound-bilirubin": i("Rebound Hyperbilirubinemia Risk Score predicts bilirubin returning to treatment levels after phototherapy stops.",
    "Enter gestational age < 38 weeks, age at stopping and the TSB below threshold.",
    ["< 20: low risk", "20–29: intermediate (inferred band)", "≥ 30: higher risk — recheck TSB"],
    "Neonates ≥ 35 weeks after inpatient phototherapy.",
    "Middle band is inferred; follow AAP 2022 rebound check guidance."),
  "rse": i("RSE (Risk Score for Asthma Exacerbation) predicts future asthma exacerbations in children.",
    "Mark each risk factor.",
    ["0–10: 5% risk in 6 months", "41–50: 12–15%", "91–100: 37–45%"],
    "Patients with established asthma at review.",
    "Derived in trial populations with poorly controlled asthma; not externally validated."),
  "rochester": i("Rochester criteria identify febrile infants ≤ 60 days at low risk of serious bacterial infection.",
    "Mark each low-risk criterion.",
    ["All met: low risk — outpatient care may be considered", "Any not met: full evaluation"],
    "Well-appearing febrile infants ≤ 60 days.",
    "Lower sensitivity than newer rules (PECARN, Step-by-Step)."),
  "rule-of-7s-lyme": i("Rule of 7s distinguishes Lyme meningitis from viral meningitis in children.",
    "Enter headache days, CSF mononuclear cells and look for cranial nerve VII palsy.",
    ["Low risk: < 7 days headache, < 70% CSF mononuclear cells, no CN VII palsy", "Any present: not low risk — treat while awaiting serology"],
    "Children with meningitis in Lyme-endemic areas.",
    "Confirm with Lyme serology."),
  "scorma": i("SCORMA (Scoring Mastocytosis) index grades skin mastocytosis severity in children (extent A, intensity B, subjective symptoms C).",
    "Enter extent, intensity and symptoms; score = A/5 + 5B + 2C/5.",
    ["Range 0–100; higher = more severe"],
    "Children with cutaneous mastocytosis.",
    "Track change over time."),
  "step-by-step": i("Step-by-Step approach stratifies febrile infants ≤ 90 days for IBI (Invasive Bacterial Infection).",
    "Answer each step in order.",
    ["Ill-appearing, age ≤ 21 days or leukocyturia: high risk", "PCT ≥ 0.5: high risk", "CRP > 20 mg/L or ANC > 10,000: intermediate", "None: low risk"],
    "Well-appearing febrile infants ≤ 90 days.",
    "Stop at the first positive step."),
  "crafft": i("CRAFFT (Car, Relax, Alone, Forget, Friends, Trouble) screens adolescents for substance use.",
    "Ask the six questions after screening for use.",
    ["0–1: low risk", "≥ 2: high risk — further assessment"],
    "Adolescents 12–21 years.",
    "Assure confidentiality where possible."),
  "flacc": i("FLACC (Face, Legs, Activity, Cry, Consolability) scale assesses pain in children who cannot report it.",
    "Score each item 0–2.",
    ["0: relaxed", "1–3: mild discomfort", "4–6: moderate pain", "7–10: severe pain"],
    "Children 2 months–7 years or non-verbal children.",
    "Reassess after analgesia."),
  "tonsillectomy-guideline": i("AAO-HNSF (American Academy of Otolaryngology–Head and Neck Surgery Foundation) guideline on tonsillectomy in children.",
    "Review the indications.",
    ["Recurrent throat infection meeting Paradise criteria", "Obstructive sleep-disordered breathing"],
    "Children considered for tonsillectomy.",
    "Watchful waiting is recommended when criteria are not met."),
  "urine-anion-gap": i("UAG (Urine Anion Gap = Na + K − Cl) differentiates causes of normal anion gap metabolic acidosis.",
    "Enter urine sodium, potassium and chloride.",
    ["Negative: GI bicarbonate loss (diarrhoea)", "Positive: renal tubular acidosis"],
    "Normal anion gap metabolic acidosis.",
    "Unreliable when urine Na < 20 mmol/L or with other anions (ketones, drugs)."),
  "medped-fh": i("MEDPED (Make Early Diagnosis to Prevent Early Deaths) criteria diagnose FH by total cholesterol and family history.",
    "Pick age and the closest relative with FH.",
    ["Total cholesterol at or above the threshold for age and relative: FH likely", "Below: FH unlikely"],
    "Children and young adults with raised cholesterol.",
    "Thresholds depend on age and the closest affected relative."),
  "vbac-flamm": i("VBAC (Vaginal Birth After Caesarean) Flamm score predicts success of trial of labour after caesarean.",
    "Mark each predictor.",
    ["0–2: ≈ 49% success", "3: ≈ 60%", "4: ≈ 67%", "5: ≈ 77%", "6: ≈ 89%", "7–10: ≈ 93–95%"],
    "Women with prior caesarean in labour.",
    "Applied at admission in labour."),
  "vurx": i("VURx (Vesicoureteral Reflux Index) predicts spontaneous resolution of VUR from sex, grade, ureteral anomaly and timing.",
    "Mark each factor.",
    ["Low, intermediate and high-risk groups (grouping unconfirmed)", "Higher score = lower chance of resolution"],
    "Children with primary VUR on VCUG.",
    "Grouping not confirmed in the source."),
  "wat-1": i("WAT-1 (Withdrawal Assessment Tool-1) detects opioid and benzodiazepine withdrawal in children.",
    "Score 11 items over the last 12 hours, the stimulus and the recovery.",
    ["≥ 3: withdrawal likely", "< 3: withdrawal unlikely", "Maximum 12"],
    "Children weaning from ≥ 5 days of opioids or benzodiazepines.",
    "Score twice daily during weaning."),

  // Sports Medicine
  "sports-bee": i("BEE (Basal Energy Expenditure, Harris-Benedict 1919) is the energy needed at complete rest; multiplied by activity and stress factors it gives TDEE (Total Daily Energy Expenditure).",
    "Enter sex, weight, height and age (adults ≥ 18). Optionally choose an activity level and a stress factor (1.0–2.0 for injury or surgery).",
    ["BEE = calories burnt at complete rest", "Total daily energy = maintenance intake at the chosen activity level", "Eat below it to lose weight, above it to gain", "Activity: 1.2 sedentary · 1.375 light · 1.55 moderate · 1.725 hard · 1.9 very hard"],
    "Nutrition planning for athletes, weight management and recovery from injury or surgery.",
    "Harris-Benedict overestimates by ≈ 5–15% in modern populations; Mifflin-St Jeor is an alternative. For children use Schofield or WHO equations."),
  "ndi": i("NDI (Neck Disability Index, Vernon & Mior) is a 10-section questionnaire measuring how neck pain affects daily activities.",
    "Score each section 0 (no disability) to 5 (worst statement). Sections may be left blank, but at least 8 must be answered.",
    ["0–4 (0–8%): no disability", "5–14 (10–28%): mild", "15–24 (30–48%): moderate", "25–34 (50–68%): severe", "35–50 (70–100%): complete disability"],
    "Neck pain, whiplash and cervical radiculopathy, at baseline and follow-up to track change.",
    "Minimal clinically important difference ≈ 5–10 points (10–20%). With fewer than 10 sections the score is expressed as a percentage of those answered."),
  "rip-patella": i("RIP (Recurrent Instability of the Patella) score predicts 10-year risk of recurrent instability after a first lateral patellar dislocation.",
    "Mark each factor at the first dislocation. Optionally enter TT-TG (Tibial Tubercle–Trochlear Groove) distance and PL (Patellar Length) to calculate the ratio.",
    ["0–1: low risk, ≈ 0%", "2–3: intermediate risk, ≈ 30.6%", "4–5: high risk, ≈ 79.2% recurrent instability at 10 years"],
    "First-time lateral patellar dislocation, to decide between non-operative care and early stabilisation surgery.",
    "Needs plain radiographs and T2-weighted MRI for dysplasia and TT-TG/PL."),
  "rapid-hip": i("RAPID score estimates the probability of high-grade (ALAD, Acetabular Labrum Articular Disruption grade 3–4) acetabular chondrolabral damage in FAI (Femoroacetabular Impingement) before hip arthroscopy.",
    "Choose sex and Tönnis grade on AP pelvis X-ray, and mark cam morphology (or enter the alpha angle on Dunn view).",
    ["0–1: low risk (score 0 ≈ 10.5%)", "2–3: intermediate risk (score 2 ≈ 37%)", "4–5: high risk (≈ 74–88%; score 5 ≈ 88%)"],
    "Pre-operative counselling of hip arthroscopy candidates with FAI.",
    "Tönnis grade 3 is not a candidate — do not score. Higher scores predict poorer arthroscopy outcomes and possible need for cartilage procedures."),

  // Transfusion Medicine
  "blood-volume": i("TBV (Total Blood Volume) by the Nadler formula (adults and children ≥ 25 kg) or by mL/kg for neonates and small children, with RBC (Red Blood Cell) and plasma volumes from the Hct (haematocrit).",
    "Choose the patient category and enter weight. For ≥ 25 kg / adults also enter sex and height. Add Hct for RBC and plasma volume.",
    ["Preterm 100 · term neonate 85 · infant 1–4 months 75 · child < 25 kg 70 mL/kg", "RBC volume = TBV × Hct; plasma volume = TBV × (1 − Hct)", "Adult male 180 cm, 70 kg ≈ 5.0 L"],
    "Input for plasma exchange, red cell exchange, cryoprecipitate and other dosing calculations.",
    "Nadler is less accurate at extremes of body habitus."),
  "cci-platelets": i("CCI (Corrected Count Increment) measures platelet transfusion response, corrected for BSA (Body Surface Area) and the platelet dose.",
    "Enter pre- and post-transfusion counts (×10³/µL), when the post count was drawn, BSA (or height and weight) and platelets transfused (×10¹¹; apheresis unit ≈ 3–4).",
    ["1 h CCI ≥ 7,500: adequate response", "1 h CCI < 7,500 (some use < 5,000) on two ABO-compatible fresh transfusions: refractoriness — consider HLA/HPA antibodies", "18–24 h CCI < 4,500 with good 1 h CCI: non-immune consumption"],
    "Thrombocytopenic patients with poor platelet increments.",
    "Use fresh (< 72 h), ABO-compatible platelets before diagnosing refractoriness."),
  "rbc-units-screen": i("Estimates how many donor RBC units must be phenotyped to find enough antigen-negative units for a patient with red-cell alloantibodies.",
    "Enter the number of units needed and mark each antibody the patient has.",
    ["Units to screen = units needed ÷ product of antigen-negative frequencies (rounded up)", "Example: 2 units, anti-K + anti-E: 0.91 × 0.70 = 0.637 → screen 4 units"],
    "Planning blood for patients with one or more alloantibodies.",
    "Frequencies are for White donors; use local donor data where available. Large numbers mean longer turnaround — warn clinicians early."),
  "sickle-rbc-exchange": i("Estimates donor RBC volume for automated red cell exchange in SCD (Sickle Cell Disease) to lower HbS (sickle haemoglobin) to target, using a log-depletion model.",
    "Enter sex, height and weight (or TBV), initial and target Hct, replacement unit Hct, and initial and target HbS.",
    ["Volume = TBV × (average Hct ÷ replacement Hct) × ln(HbS initial ÷ HbS target)", "Target HbS < 30%", "Target Hct ≈ 30%, avoid > 36%"],
    "Acute stroke, acute chest syndrome, pre-operative and chronic transfusion programmes.",
    "A planning estimate; apheresis devices compute the exchange internally."),
  "plasmapheresis": i("TPE (Therapeutic Plasma Exchange) one-compartment model: the fraction of a substance left after n exchanges is e^(−n × plasma volumes exchanged).",
    "Enter plasma volume (or TBV and Hct), the exchange volume (or plasma volumes per procedure), the number of exchanges and optionally the starting concentration.",
    ["1.0 plasma volume removes ≈ 63%", "1.5 volumes ≈ 78%", "2.0 volumes ≈ 86%"],
    "Planning a course of plasma exchange.",
    "Ignores synthesis and redistribution. IgM (≈ 75% intravascular) follows the model; IgG (≈ 45%) re-equilibrates, so 5 exchanges over 7–10 days are typical."),
  "pbsc-collection": i("PBSC (Peripheral Blood Stem Cell) collection predicts the CD34+ cell yield of apheresis, or the blood volume to process for a target dose.",
    "Enter recipient weight, peripheral CD34+ count and either the volume to process or a target dose. Collection efficiency defaults to 50%.",
    ["≥ 2 ×10⁶ CD34+/kg: minimum for autologous engraftment", "4–5 ×10⁶/kg: optimal", "Peripheral CD34+ < 10/µL: poor mobilisation (consider plerixafor); > 20/µL: start collection"],
    "Planning stem cell apheresis for transplant.",
    "Collection efficiency is device-dependent (typically 40–60%)."),
  "plasma-dose": i("Plasma (FFP, Fresh Frozen Plasma) dose by weight for coagulopathy in active bleeding.",
    "Enter weight; dose defaults to 15 mL/kg and unit volume to 250 mL.",
    ["10–15 mL/kg raises most coagulation factors by ≈ 15–20% (to ≈ 30% activity, the haemostatic level)", "Units = total volume ÷ unit volume, rounded up"],
    "Active bleeding with coagulation factor deficiency.",
    "Use ABO-compatible plasma. Watch for TACO (Transfusion-Associated Circulatory Overload), TRALI (Transfusion-Related Acute Lung Injury), allergic reactions and citrate toxicity."),
  "cryo-fibrinogen": i("Cryoprecipitate dose to raise fibrinogen to a goal, from the fibrinogen deficit and plasma volume.",
    "Enter plasma volume (or weight and Hct), initial and goal fibrinogen; fibrinogen per unit defaults to 250 mg.",
    ["Goal 100–150 mg/dL; obstetric haemorrhage ≥ 200 mg/dL", "≈ 15 mL per single unit; pool of 5 ≈ 75–100 mL", "Rule of thumb: 1 unit per 10 kg raises fibrinogen ≈ 50–100 mg/dL"],
    "Bleeding with hypofibrinogenaemia (DIC, massive transfusion, obstetric haemorrhage).",
    "Blood banks often issue pre-pooled doses of 5 units. Recheck fibrinogen after."),
  "rhig-dose": i("RhIG (Rh(D) Immune Globulin) dose after FMH (Fetomaternal Haemorrhage) to prevent HDFN (Haemolytic Disease of the Fetus and Newborn).",
    "Enter the fetal cell % from Kleihauer-Betke or flow cytometry; maternal blood volume defaults to 5000 mL.",
    ["Each 300 µg vial covers 30 mL fetal whole blood", "Vials: decimal < 0.5 round down, ≥ 0.5 round up, then add 1", "Example: 1.2% × 5000 = 60 mL → 3 vials"],
    "Rh(D)-negative, non-immunised women with an Rh(D)-positive (or unknown) baby after delivery or a sensitising event.",
    "Give within 72 h. Large doses may need IV products (WinRho / Rhophylac) per labelling."),
  "dli-volume": i("DLI (Donor Lymphocyte Infusion) planning: donor blood volume to process by apheresis to collect the target CD3+ T-cell dose.",
    "Enter recipient weight, target CD3+ dose per kg, number of doses, donor WBC, lymphocyte % and CD3+ %. Collection efficiency defaults to 50%.",
    ["Output: litres to process, total CD3+ needed and donor CD3+ per mL", "> ≈ 10–15 L (2–3 donor blood volumes): plan two collections"],
    "Relapse or mixed chimerism after allogeneic stem cell transplant.",
    "Escalating doses (1 ×10⁶ → 10⁷ → 10⁸ CD3+/kg) reduce GVHD (Graft-Versus-Host Disease) risk."),
  "iut-volume": i("IUT (Intrauterine Transfusion) volume of donor RBCs to raise fetal Hct, from the fetoplacental volume (EFW, Estimated Fetal Weight × 0.14 mL/g).",
    "Enter EFW (g), initial fetal Hct, goal Hct and donor unit Hct.",
    ["Goal Hct typically 40–50%", "Donor unit Hct typically 75–85%", "Example: EFW 1000 g, Hct 20 → 30, donor 85 = 16.5 mL"],
    "Fetal anaemia (e.g. alloimmune HDFN) needing umbilical vein transfusion.",
    "Recheck fetal Hct at the end of the procedure; next IUT when Hct is expected to fall to ≈ 25–30%."),
  "neonatal-partial-exchange": i("Isovolaemic partial exchange for neonatal polycythaemia: volume of blood to remove and replace with normal saline.",
    "Enter weight, blood volume per kg (default 85 term, 100 preterm), observed venous Hct and desired Hct.",
    ["Volume = blood volume × (observed − desired Hct) ÷ observed Hct", "Desired Hct usually 50–55%", "Example: 3 kg, Hct 70 → 55 = 55 mL"],
    "Symptomatic infants with venous Hct > 65%, or asymptomatic with Hct > 70–75%.",
    "Replace with normal saline; plasma or albumin is not needed."),

  // Rehabilitation Medicine
  "cockcroft-gault": i("CrCl (Creatinine Clearance) by the Cockcroft-Gault equation: (140 − age) × weight ÷ (72 × creatinine), × 0.85 for women.",
    "Enter sex, age, weight and serum creatinine (mg/dL; µmol/L ÷ 88.4). Add height to get IBW (Ideal Body Weight) and ABW (Adjusted Body Weight) results.",
    ["≥ 90: normal", "60–89: mildly reduced", "30–59: moderately reduced", "15–29: severely reduced", "< 15: kidney failure", "Weight: BMI < 18.5 actual · 18.5–24.9 IBW · ≥ 25 adjusted"],
    "Drug dose adjustment in adults.",
    "Not valid in AKI (creatinine not at steady state) or extremes of muscle mass; overestimates GFR because creatinine is also secreted."),
  "rehab-bmi": i("BMI (Body Mass Index) estimates body fat from weight and height; BSA (Body Surface Area, Mosteller) is used for drug dosing and indexing (e.g. cardiac index).",
    "Enter weight (kg) and height (cm).",
    ["< 18.5 underweight · 18.5–24.9 normal · 25–29.9 overweight", "30–34.9 obesity I · 35–39.9 obesity II · ≥ 40 obesity III", "Average adult BSA ≈ 1.7–1.9 m²"],
    "Nutritional assessment, obesity screening and BSA-based dosing.",
    "Asian populations often use ≥ 23 overweight and ≥ 27.5 obese; children use BMI-for-age percentiles."),
  "curb-65": i("CURB-65 (Confusion, Urea, Respiratory rate, Blood pressure, age ≥ 65) predicts 30-day mortality in CAP (Community-Acquired Pneumonia).",
    "Mark each criterion (1 point each). You can enter BUN instead of marking urea.",
    ["0: 0.6% — outpatient", "1: 2.7% — outpatient", "2: 6.8% — short stay or supervised outpatient", "3: 14.0% — hospitalise, consider ICU", "4–5: 27.8% — hospitalise, assess for ICU"],
    "Adults with community-acquired pneumonia.",
    "Clinical judgement and social factors override the score. CRB-65 (no urea) can be used in the community."),
  "ottawa-ankle": i("Ottawa Ankle Rule decides whether ankle or foot X-rays are needed after acute ankle injury.",
    "Mark pain zones, bony tenderness and weight-bearing ability.",
    ["Malleolar pain + lateral/medial malleolar tenderness or unable to bear weight: ankle X-ray", "Midfoot pain + 5th metatarsal/navicular tenderness or unable to bear weight: foot X-ray", "Neither: fracture unlikely (sensitivity ≈ 98–99%)"],
    "Acute ankle injury in adults (also validated in children ≥ 5).",
    "Do not apply with intoxication, multiple painful injuries, head injury, reduced leg sensation or injury > 10 days old."),
  "mrs": i("mRS (Modified Rankin Scale) grades global disability and dependence after stroke from 0 (no symptoms) to 6 (dead).",
    "Choose the single grade that best describes the patient.",
    ["0–2: functional independence (good outcome)", "3–5: dependent, help needed rises with grade", "6: death"],
    "Stroke outcome, usually reported at 90 days; common trial endpoint.",
    "Inter-rater variability; structured interviews improve reliability."),
  "berg-balance": i("BBS (Berg Balance Scale) rates 14 balance tasks to assess fall risk in older adults.",
    "Score each task 0 (unable / needs most help) to 4 (independent and safe).",
    ["41–56: low fall risk (independent)", "21–40: medium fall risk (walking with assistance)", "0–20: high fall risk (wheelchair-bound)", "< 45: increased fall risk in older adults"],
    "Older adults, stroke and neurological rehabilitation, fall-risk screening.",
    "Minimal detectable change ≈ 4–7 points depending on the starting score."),
  "pawss": i("PAWSS (Prediction of Alcohol Withdrawal Severity Scale) identifies inpatients at risk of complicated alcohol withdrawal (seizures, DTs, Delirium Tremens).",
    "First answer the threshold question; if positive, mark the 8 interview items and 2 clinical items (1 point each).",
    ["Threshold not met: not at risk", "< 4: low risk", "≥ 4: high risk of moderate–severe (complicated) withdrawal"],
    "Medically ill inpatients on admission.",
    "Consider prophylaxis and close monitoring for scores ≥ 4."),
  "sins": i("SINS (Spinal Instability Neoplastic Score) assesses spinal instability caused by tumour from location, pain, lesion type, alignment, collapse and posterolateral involvement.",
    "Choose one option in each of the six categories.",
    ["0–6: stable", "7–12: indeterminate (possibly impending) instability", "13–18: unstable", "≥ 7: surgical consultation"],
    "Patients with spinal metastases or primary spinal tumours.",
    "Requires CT/MRI review; does not assess neurological compromise."),
  "go-far": i("GO-FAR (Good Outcome Following Attempted Resuscitation) predicts survival to discharge with good neurological function (CPC, Cerebral Performance Category 1) after in-hospital cardiac arrest.",
    "Mark each pre-arrest condition present at admission and choose the age band.",
    ["≤ −6: above average (> 15%)", "−5 to 13: average (3–15%)", "14–23: low (1–3%)", "≥ 24: very low (< 1%)"],
    "Code-status (DNR) discussions with patients and families on admission.",
    "Informs discussion; not to be used alone to withhold resuscitation."),
  "dast-10": i("DAST-10 (Drug Abuse Screening Test-10) screens for problems from drug use (excluding alcohol and tobacco) over the past 12 months.",
    "Answer the 10 yes/no questions. Item 3 is reverse-scored (no = 1 point).",
    ["0: no problems — no action", "1–2: low — monitor", "3–5: moderate — further investigation", "6–8: substantial — intensive assessment", "9–10: severe — intensive assessment"],
    "Adults in primary care, rehabilitation and addiction services.",
    "A screen, not a diagnosis; follow up positive results."),
  "katz-adl": i("Katz Index of Independence in ADL (Activities of Daily Living) scores six basic functions: bathing, dressing, toileting, transferring, continence and feeding.",
    "Mark each function the patient performs without supervision, direction or personal help.",
    ["6: full function (independent)", "3–5: moderate impairment", "≤ 2: severe functional impairment"],
    "Older adults and rehabilitation patients; care and placement planning.",
    "Does not measure instrumental ADLs — use the Lawton IADL scale."),
  "bam": i("BAM (Brief Addiction Monitor) tracks substance use, risk factors and protective factors over the past 30 days.",
    "Answer the 16 scored items (item 5 only if any alcohol use). Item 7 (drugs used) is descriptive; item 17 is reported on its own.",
    ["Use (items 4, 5, 6; 0–12): any ≥ 1 = concern", "Risk (items 1, 2, 3, 8, 11, 15; 0–24): ≥ 12 = concern", "Protective (items 9, 10, 12, 13, 14, 16; 0–24): ≤ 12 = concern", "Protective > risk: lower risk of use"],
    "Monitoring patients in substance-use treatment over time.",
    "No validated total score. Low satisfaction (item 17) should prompt discussion of treatment changes."),
  "rehab-crafft": i("CRAFFT 2.1 (Car, Relax, Alone, Forget, Friends, Trouble) screens adolescents for substance use risk.",
    "Enter Part A days of use (past 12 months). If all are 0, only the Car question applies; otherwise answer all six Part B questions.",
    ["All Part A = 0: score not calculated (counsel if Car = yes)", "0–1: lower risk — brief advice", "≥ 2: high risk for substance use disorder — brief intervention and referral"],
    "Adolescents aged 12–21.",
    "Score ≥ 2: sensitivity ≈ 0.80, specificity ≈ 0.86. Assure confidentiality where possible.")
};
TOOL_INFO["cage"] = i("CAGE (Cut down, Annoyed, Guilty, Eye-opener) is a four-question screen for lifetime alcohol misuse.",
  "Ask the four yes/no questions about lifetime drinking, before any other alcohol questions.",
  ["0–1: negative screen (low likelihood of alcohol use disorder)", "≥ 2: positive screen — assess further (AUDIT, DSM-5)", "Eye-opener 'yes' alone: assess further", "Cut-off 2: sensitivity ≈ 71–93%, specificity ≈ 77–96%"],
  "Adults in primary care, sleep and general clinics when alcohol misuse is suspected.",
  "Screens lifetime problems, not current risky or binge drinking; not a diagnosis. Some clinicians use ≥ 1 in higher-risk groups.");
TOOL_INFO["stanford-sleepiness"] = i("SSS (Stanford Sleepiness Scale) is a single-item 1–7 rating of how sleepy a person feels at this moment.",
  "Ask the patient to pick the one statement that best describes how they feel right now; note the time of rating. If asleep, no score is recorded.",
  ["1–3: alert to relaxed-awake — expected during waking hours", "4–7: increasing sleepiness", "> 3 at a usually alert time: significant sleep debt or excessive sleepiness"],
  "Tracking momentary sleepiness, ideally repeated through the day (e.g. hourly).",
  "Not validated in children and not a diagnostic test. For habitual daytime sleepiness use the Epworth Sleepiness Scale.");
TOOL_INFO["rehab-bee"] = TOOL_INFO["sports-bee"];
TOOL_INFO["rehab-wat-1"] = TOOL_INFO["wat-1"];
TOOL_INFO["rehab-ndi"] = TOOL_INFO["ndi"];
TOOL_INFO["visual-acuity-snellen"] = i("VA (visual acuity) with the Snellen chart: test distance over the smallest line read (20/x ft or 6/x m), converted to decimal, MAR (minimum angle of resolution) and logMAR (log10 of MAR).",
  "Test each eye (OD right, OS left) and optionally both (OU) at 20 ft / 6 m. Enter the smallest line read and any letters missed (−) or extra (+) on it, or CF (counts fingers), HM (hand motion), LP (light perception) or NLP. Choose uncorrected (sc), corrected (cc) or pinhole (ph).",
  ["20/20 (6/6, logMAR 0.0): normal; 20/15 or better is common in young adults", "6/12 (20/40) or better: no impairment (WHO, better eye)", "Worse than 6/12 to 6/18 (20/40–20/70): mild impairment", "Worse than 6/18 to 6/60 (20/70–20/200): moderate impairment", "Worse than 6/60 to 3/60 (20/200–20/400): severe impairment", "Worse than 3/60 (logMAR > 1.3): blindness", "Best-corrected 20/200 or worse in the better eye: US legal blindness"],
  "Routine eye examination, screening, driving and occupational standards, and tracking change over time.",
  "Partial-line correction assumes 5 letters per line (0.02 logMAR per letter). CF/HM conversions are research approximations; LP/NLP are not converted. A ≥ 2-line difference between eyes or pinhole improvement needs further testing. Driving rules vary locally.");
TOOL_INFO["ishihara"] = i("Ishihara pseudo-isochromatic plates screen for congenital red-green colour vision deficiency (protan = red, deutan = green).",
  "Test in good daylight at about 75 cm, about 3 s per plate. Choose the edition, record whether plate 1 (demonstration) was read, and count the screening plates read correctly. Optionally record what was seen on the classification plates.",
  ["Plate 1 not read: invalid test", "38-plate: ≥ 17 of 21 normal · 14–16 borderline · ≤ 13 deficient", "24-plate: ≥ 13 of 15 normal · 10–12 borderline · ≤ 9 deficient", "14-plate: ≥ 10 of 11 normal · 8–9 borderline · ≤ 7 deficient", "Classification plates: right number only = protan, left only = deutan; both with one fainter = mild form"],
  "Screening for congenital red-green deficiency in clinics, schools and occupational checks; prevalence about 8% of males and 0.5% of females.",
  "Does not detect tritan (blue-yellow) defects and is not a severity grade. Acquired defects (optic neuropathy, drug toxicity) and a new asymmetry between eyes need further testing. Confirm cut-offs against the booklet of your edition.");
TOOL_INFO["hydroxychloroquine-dose"] = i("HCQ (hydroxychloroquine, Plaquenil) maximum dose by actual body weight to reduce the risk of retinopathy (AAO, American Academy of Ophthalmology, 2016).",
  "Enter actual body weight and tablet strength (200 mg if left blank). Optionally enter the prescribed daily dose and risk factors to flag over-dosing and screening needs.",
  ["Maximum ≤ 5.0 mg/kg/day actual weight (often also capped at 400 mg/day)", "Weekly maximum = 7 × daily maximum (35 mg/kg/week), shown as tablets per week", "Risk at ≤ 5 mg/kg/day: < 1% in 5 years, < 2% up to 10 years, about 20% after 20 years", "Prescribed > 5 mg/kg/day: above the limit, risk rises steeply", "Major risk factors: > 5 mg/kg/day, > 5 years of use, eGFR < 60, tamoxifen, macular disease"],
  "Starting or reviewing hydroxychloroquine (lupus, rheumatoid arthritis and others) and planning retinal screening.",
  "Use real, not ideal, body weight (the 2011 6.5 mg/kg ideal-weight rule is no longer recommended). Baseline exam in the first year; annual screening after 5 years, or from the start with major risk factors (10-2 field, 24-2/30-2 in Asian patients, plus SD-OCT). Chloroquine limit is ≤ 2.3 mg/kg/day.");
TOOL_INFO["sjogren-acr-eular"] = i("2016 ACR/EULAR (American College of Rheumatology / European League Against Rheumatism) weighted criteria for classifying primary Sjögren's syndrome.",
  "Confirm the entry criterion and that no exclusion applies, then tick each positive item. Stop anticholinergic drugs long enough before the dryness tests.",
  ["Labial gland biopsy focus score ≥ 1: 3 points", "Anti-SSA/Ro positive: 3 points", "Ocular Staining Score ≥ 5 (or van Bijsterveld ≥ 4): 1 point", "Schirmer ≤ 5 mm/5 min: 1 point", "Unstimulated saliva flow ≤ 0.1 mL/min: 1 point", "Total ≥ 4 (range 0–9): meets criteria", "Total < 4: does not meet criteria", "Sensitivity 96%, specificity 95%"],
  "Patients with dry eyes or mouth, or systemic features suggesting Sjögren's, being considered for classification or research enrolment.",
  "Classification criteria for research and trials: they support but do not replace clinical diagnosis. Anti-SSA alone (3 points) needs at least one more positive item. Not applicable with an exclusion such as prior head/neck radiation or active hepatitis C.");
TOOL_INFO["prostate-volume-psad"] = i("Prostate volume by the ellipsoid formula (length × width × height × 0.52, π/6) and PSAD (PSA density = PSA / volume) from TRUS (transrectal ultrasound) or MRI.",
  "Enter the three prostate dimensions in cm (divide mm by 10) and, optionally, the PSA.",
  ["Volume: normal adult about 20–25 mL · > 30 mL enlarged · > 80 mL large", "PSAD ≥ 0.15 ng/mL/cc: higher risk of clinically significant cancer, supports biopsy", "With PI-RADS 3: PSAD 0.10–0.15 favours biopsy · < 0.10 low risk"],
  "Raised PSA, biopsy decisions, BPH surgery planning.",
  "The ellipsoid formula can misestimate large or irregular glands. 1 mL = 1 cc.");
TOOL_INFO["uro-urine-output"] = i("Urine output rate (mL/kg/h), 24-hour output and simple fluid balance (intake − urine output), graded by KDIGO (Kidney Disease: Improving Global Outcomes) AKI (acute kidney injury) criteria.",
  "Enter weight, urine collected and the collection period (24 h if blank). Add intake for a balance.",
  ["< 0.5 mL/kg/h for ≥ 6 h: oliguria, KDIGO stage 1", "< 0.5 for ≥ 12 h: stage 2", "< 0.3 for ≥ 24 h or anuria ≥ 12 h: stage 3", "Adult 24 h: < 400 mL oliguria · < 100 mL anuria · > 3,000 mL polyuria", "Children: < 1 mL/kg/h oliguria"],
  "Monitoring hospitalised, postoperative or critically ill patients.",
  "Balance excludes insensible losses (about 500–800 mL/day in adults).");
TOOL_INFO["ipss-aua-si"] = i("AUA-SI (American Urological Association Symptom Index) / IPSS (International Prostate Symptom Score): 7 symptom questions over the past month; IPSS adds a separate QoL (quality of life) question.",
  "Choose an answer for each of the 7 symptoms; the QoL item is optional and not added.",
  ["0–7: mild", "8–19: moderate", "20–35: severe", "Storage subscore = frequency + urgency + nocturia; voiding = the rest", "Change of about 3 points: smallest change patients notice"],
  "Men with LUTS (lower urinary tract symptoms), suspected BPH (benign prostatic hyperplasia), and treatment follow-up.",
  "The score does not diagnose BPH; exclude infection, cancer and neurogenic bladder.");
TOOL_INFO["renal-nephrometry"] = i("R.E.N.A.L. nephrometry score grades renal mass anatomical complexity: Radius, Exophytic/endophytic, Nearness to collecting system, Anterior/posterior, Location to polar lines, with an h suffix if hilar.",
  "Score each item from contrast CT or MRI; A is a letter only (a, p or x).",
  ["4–6: low complexity", "7–9: moderate complexity", "10–12: high complexity", "Label example: 8p, 10ah"],
  "Planning partial nephrectomy, ablation or radical nephrectomy.",
  "Describes anatomy, not cancer risk.");
TOOL_INFO["twist"] = i("TWIST (Testicular Workup for Ischemia and Suspected Torsion) score estimates the risk of testicular torsion in acute scrotal pain.",
  "Tick each finding: swelling and hard testis 2 points each; others 1.",
  ["0–2: low risk", "3–4: intermediate risk, scrotal Doppler ultrasound", "5–7: high risk, urgent surgical exploration", "Paediatric validation (Sheth 2016): low 0, high ≥ 6"],
  "Acute scrotal pain in children and adults.",
  "Clinical judgement overrides the score; do not delay surgery when torsion is likely.");
TOOL_INFO["psa-doubling-time"] = i("PSADT (PSA doubling time) from the least-squares slope of ln(PSA) against time: PSADT = ln 2 / slope (months). PSA velocity is also shown.",
  "Enter 2–4 PSA values with their dates, ideally ≥ 3 values, ≥ 4 weeks apart, within about 12 months, with no change in therapy.",
  ["< 3 months: very high risk of metastasis and death", "≤ 10 months in non-metastatic castration-resistant disease: high risk", "After prostatectomy: > 12 months (ISUP < 4) EAU low-risk recurrence · < 12 months high risk", "Slope ≤ 0: no doubling (PSA not rising)"],
  "Biochemical recurrence and castration-resistant prostate cancer.",
  "Very low PSA values (< 0.2) and few points make the estimate unstable.");
TOOL_INFO["imdc-heng"] = i("IMDC (International Metastatic RCC Database Consortium, Heng criteria) model for survival in metastatic RCC (renal cell carcinoma) at the start of first-line systemic therapy.",
  "Tick each risk factor present (1 point each). Corrected Ca = Ca + 0.8 × (4.0 − albumin).",
  ["0: favourable, median OS not reached", "1–2: intermediate, median OS about 27 months", "3–6: poor, median OS about 8.8 months"],
  "Choosing first-line therapy and counselling in metastatic RCC.",
  "Derived in the VEGF-targeted era; survival with modern immunotherapy is better.");
TOOL_INFO["uro-urine-anion-gap"] = i("UAG (urine anion gap) = (Na + K) − Cl in spot urine, an indirect marker of urinary NH4+ (ammonium) excretion.",
  "Enter spot urine sodium, potassium and chloride (mEq/L).",
  ["Negative (typically −20 to −50): extrarenal cause (diarrhoea) or proximal (type 2) RTA", "Positive: distal (type 1) RTA, type 4 RTA or renal failure"],
  "Normal anion gap (hyperchloraemic) metabolic acidosis only.",
  "Unreliable with unmeasured anions (ketones, hippurate, penicillins), volume depletion (urine Na < 20) or polyuria; use the urine osmolal gap.");
TOOL_INFO["leibovich-2018"] = i("2018 Leibovich model: PFS (progression-free survival) and CSS (cancer-specific survival) after surgery for non-metastatic RCC, by subtype: ccRCC (clear cell) points, papRCC (papillary) and chrRCC (chromophobe) groups.",
  "Pick the RCC type from final pathology, then fill the items marked for that type (cc, pap, chr).",
  ["ccRCC PFS score 0 → 98/97/96% at 5/10/15 y · ≥ 15 → 1/<1/<1%", "ccRCC CSS score 0 → 99/99/98% · ≥ 18 → 10/3/1%", "papRCC group 1/2/3 PFS at 5 y: 97% / 89% / 60%", "chrRCC group 1/2/3 PFS at 5 y: 94% / 71% / 13%"],
  "Surveillance planning, adjuvant therapy and trial eligibility after nephrectomy.",
  "Only for non-metastatic disease with final pathology.");
TOOL_INFO["stone-score-ureteral"] = i("STONE score (Sex, Timing, Origin, Nausea, Erythrocytes) estimates the probability of an uncomplicated ureteral stone in flank pain.",
  "Choose an option for each of the five items.",
  ["0–5: low probability (about 9–10%)", "6–9: moderate (about 51%)", "10–13: high (about 89%); alternative serious diagnosis about 1.6%"],
  "Adults with flank pain and no signs of infection or trauma, to decide on CT.",
  "The race item is controversial; follow local policy. Validation performance is modest in some cohorts.");
TOOL_INFO["body-fluid-balance"] = i("Body fluid balance by inputs and outputs: each fluid's sodium content splits its volume into a 0.9% saline equivalent and a free-water remainder (Kaptein 2016).",
  "Enter the volume (mL) of each loss and input over the period; enter urine [Na+] if measured (65 if blank) and [Na+] for TPN, enteral feeds and other fluids.",
  ["Losses: saline = −[Na] × volume / 154; water = −volume − saline", "Inputs: saline = [Na] × volume / 154; water = volume − saline", "Packed RBCs: about 2.8 mL saline per mL, no free water", "Example: 2 L urine, Na 77 → saline −1,000 mL, water −1,000 mL"],
  "Hospitalised patients with sodium or volume disorders.",
  "Hypernatraemia: replace half the free-water deficit (lower Na < 8–10 mEq/L per day) plus ongoing losses. Hyponatraemia: restrict free water.");
TOOL_INFO["damico-risk"] = i("D'Amico classification groups localised prostate cancer by PSA, biopsy Gleason score and clinical T stage.",
  "Enter PSA, Gleason score and T stage; the highest category met applies.",
  ["Low: PSA ≤ 10, Gleason ≤ 6, T1c–T2a (5-year recurrence < 25%)", "Intermediate: PSA > 10–20, Gleason 7 or T2b (25–50%)", "High: PSA > 20, Gleason ≥ 8 or T2c–T3a (> 50%)"],
  "Counselling at diagnosis of localised prostate cancer.",
  "Modern guidelines use NCCN / AUA groups with more categories.");
TOOL_INFO["ucsf-capra"] = i("UCSF-CAPRA (University of California San Francisco Cancer of the Prostate Risk Assessment) score from PSA, Gleason pattern, T stage, % positive cores and age.",
  "Enter PSA and age, then choose the other items.",
  ["PSA ≤ 6: 0", "PSA 6.1–10: 1", "PSA 10.1–20: 2", "PSA 20.1–30: 3", "PSA > 30: 4", "Age < 50: 1 point", "0–2: low", "3–5: intermediate", "6–10: high risk"],
  "Prognosis at diagnosis of prostate cancer.",
  "Each 2-point rise roughly doubles the risk of recurrence.");
TOOL_INFO["stone-nephrolithometry"] = i("S.T.O.N.E. nephrolithometry score (Size, Tract length, Obstruction, Number of calyces, Essence/density) from non-contrast CT before PCNL (percutaneous nephrolithotomy).",
  "Choose each item from CT; size is the stone area (length × width × π × 0.25) summed for all stones.",
  ["5–6: low complexity", "7–8: moderate", "9–13: high complexity"],
  "Planning PCNL and counselling on stone-free rates.",
  "Predicts stone-free status after PCNL, not stone recurrence (the source sheet's purpose was relabelled).");
TOOL_INFO["periop-anticoagulation"] = i("Perioperative anticoagulation plan (ACCP 2022, American College of Chest Physicians; PAUSE protocol) for warfarin and DOACs (direct oral anticoagulants).",
  "Choose the anticoagulant and the procedure's bleeding risk; add CrCl for dabigatran and thrombotic risk for warfarin.",
  ["Minimal bleeding risk: continue", "Apixaban / rivaroxaban / edoxaban: stop 1 day (low–moderate) or 2 days (high) before", "Dabigatran: CrCl ≥ 50 → 1 or 2 days; < 50 → 2 or 4 days", "Resume DOAC 24 h (low–moderate) or 48–72 h (high) after", "Warfarin: stop 5 days before; INR < 1.5; LMWH bridge only for high thrombotic risk"],
  "Planning elective urological and other surgery.",
  "Decision support, not a substitute for local protocols; discuss stents and DAPT with cardiology.");
TOOL_INFO["prostate-cancer-roach"] = i("Prostate cancer collection: links to the prostate tools, plus Roach formulas estimating lymph node, seminal vesicle (SV) and extracapsular extension (ECE) risk.",
  "Enter PSA and Gleason score for the Roach estimates; open the other tools from Urology.",
  ["Node risk = (2/3) × PSA + (Gleason − 6) × 10", "SV risk = PSA + (Gleason − 6) × 10", "ECE risk = (3/2) × PSA + (Gleason − 3) × 10", "Node risk > 15%: pelvic nodal irradiation traditionally considered"],
  "Radiotherapy field planning and as a starting point for prostate cancer tools.",
  "Roach formulas predate MRI and PSMA staging; results are clamped to 0–100%.");
TOOL_INFO["mskcc-motzer"] = i("MSKCC (Memorial Sloan-Kettering Cancer Center) / Motzer score for survival in metastatic RCC before first-line therapy.",
  "Tick each risk factor present (1 point each).",
  ["0: favourable, median OS about 30 months", "1–2: intermediate, about 14 months", "3–5: poor, about 5 months"],
  "Prognosis in metastatic RCC.",
  "Derived in the interferon era; IMDC is preferred for targeted / immunotherapy.");
TOOL_INFO["gleason-isup"] = i("Gleason score (primary + secondary pattern) and ISUP (International Society of Urological Pathology) grade group for prostate cancer.",
  "Choose the specimen and the primary and secondary patterns (biopsy: secondary = highest remaining pattern).",
  ["GG1: ≤ 6 (3+3)", "GG2: 3+4", "GG3: 4+3", "GG4: 8 (4+4, 3+5, 5+3)", "GG5: 9–10", "5-year BCR-free after prostatectomy: GG1 96% · GG2 88% · GG3 63% · GG4 48% · GG5 26%"],
  "Grading prostate biopsy and prostatectomy specimens.",
  "Tertiary higher patterns at prostatectomy are reported separately.");
TOOL_INFO["ssign"] = i("SSIGN (Stage, Size, Grade and Necrosis) score predicts cancer-specific survival after radical nephrectomy for clear cell RCC.",
  "Choose each pathology item (2002 TNM).",
  ["0–3: low risk", "4–7: intermediate", "≥ 8: high risk", "5-year CSS: 0–1 about 99% · 5 about 72% · ≥ 10 about 7%"],
  "Surveillance planning after nephrectomy for clear cell RCC.",
  "Per-score survival is approximate (Frank 2002).");
TOOL_INFO["uro-vurx"] = i("VURx (Vesicoureteral Reflux Index) from the VCUG (voiding cystourethrogram) in children with primary VUR (vesicoureteral reflux).",
  "Choose sex, reflux timing, ureteral anomaly and grade.",
  ["Range 1–6", "Higher score: lower chance of spontaneous resolution and higher risk of breakthrough febrile UTI"],
  "Counselling and follow-up planning in primary VUR.",
  "Risk-group cut-offs are not shown because they were not verified against the source.");
TOOL_INFO["ruis"] = i("RUIS (Revised Urinary Incontinence Scale): 5 items on leakage bother, frequency and amount.",
  "Answer each of the 5 items.",
  ["0–3: no or minimal", "4–8: mild", "9–12: moderate", "13–16: severe"],
  "Assessing urinary incontinence and monitoring treatment response.",
  "A symptom scale, not a diagnosis of incontinence type.");
TOOL_INFO["uiss"] = i("UISS (UCLA Integrated Staging System) combines TNM, Fuhrman grade and ECOG (Eastern Cooperative Oncology Group) performance status for RCC after nephrectomy.",
  "Choose localised or metastatic, then the T or N/M item, grade and ECOG.",
  ["Localised 5-year survival: low 91.1% · intermediate 80.4% · high 54.7%", "Metastatic: low 32% · intermediate 19.5% · high 0%"],
  "Surveillance intensity after nephrectomy and trial stratification.",
  "Uses 1997 TNM; T4 localised disease is graded high risk (per Zisman).");
TOOL_INFO["mskcc-recurrence"] = i("MSKCC (Kattan) postoperative nomogram: 5-year probability of recurrence after nephrectomy for localised RCC.",
  "Choose symptoms, histology and pathologic stage; enter tumour size.",
  ["Result: 5-year recurrence % and recurrence-free %", "Concordance about 0.74"],
  "Follow-up intensity, adjuvant therapy discussion and trial entry.",
  "Does not include necrosis, sarcomatoid / rhabdoid features or rare variants. Not for metastatic disease.");
TOOL_INFO["fuhrman-grade"] = i("Fuhrman nuclear grade for clear cell RCC by nuclear size, outline and nucleoli (highest grade present).",
  "Choose the highest grade seen on H&E.",
  ["Grade 1: about 90%+ 5-year CSS", "Grade 2: about 85%", "Grade 3: about 60%", "Grade 4: about 30–40%"],
  "Pathology reporting; feeds SSIGN, UISS and Leibovich.",
  "Now replaced by WHO/ISUP grading for clear cell and papillary RCC.");
TOOL_INFO["licurse"] = i("Licurse score predicts hydronephrosis and the need for urologic intervention in hospitalised adults with AKI, to guide renal ultrasound.",
  "Tick prior hydronephrosis (makes the risk high directly), otherwise answer the 6 items.",
  ["≤ 2: low, hydronephrosis 4.0%, intervention 1.1%", "3: medium, 6.8%, 0.5%", "≥ 4: high, 20.9%, 4.9%", "NPV about 97–99% for hydronephrosis needing intervention"],
  "New or worsening AKI in hospital.",
  "Image anyway if obstruction is strongly suspected or with a renal anomaly or transplant. Use the race item with caution.");
TOOL_INFO["asymptomatic-bacteriuria"] = i("IDSA (Infectious Diseases Society of America) 2019 guideline on screening and treating ASB (asymptomatic bacteriuria).",
  "Confirm there are no symptoms or systemic signs, then choose the population.",
  ["Screen and treat: pregnancy (4–7 days); before endourologic procedures with mucosal trauma", "Do not screen or treat: healthy women, older adults, diabetes, transplant > 1 month, catheters, spinal cord injury, children, non-urologic surgery", "No recommendation: high-risk neutropenia, transplant < 1 month"],
  "Positive urine culture without urinary symptoms.",
  "Delirium or a fall alone is not a reason to treat bacteriuria.");
TOOL_INFO["small-renal-masses"] = i("ASCO (American Society of Clinical Oncology) 2017 guideline for small renal masses (≤ 4 cm, cT1a).",
  "Read the summary points for work-up and management.",
  ["Surveillance: comorbid or limited life expectancy", "Partial nephrectomy: standard when feasible", "Ablation: < 3 cm", "Nephrology referral: eGFR < 45, proteinuria, diabetes with CKD"],
  "Newly found small renal masses.",
  "Guideline summary; individualise to the patient.");
TOOL_INFO["aua-renal-mass"] = i("AUA (American Urological Association) 2021 guideline for renal masses and localised renal cancer.",
  "Read the summary points for evaluation, biopsy, management and survivorship.",
  ["cT1a ≤ 4 cm · cT1b 4–7 · cT2 > 7 · cT3", "Genetic counselling: age ≤ 46, multifocal / bilateral, family history"],
  "Solid or complex cystic renal masses.",
  "Guideline summary; individualise to the patient.");
TOOL_INFO["aua-localized-prostate"] = i("AUA/ASTRO/SUO (American Urological Association / American Society for Radiation Oncology / Society of Urologic Oncology) 2022 risk groups and treatment for localised prostate cancer.",
  "Enter PSA, grade group and T stage; add % positive cores, > 50% core involvement and PSA density to separate very low risk.",
  ["Very low: PSA < 10, GG1, T1–T2a, < 34% cores, no core > 50%, PSAD < 0.15", "Low: PSA < 10, GG1, T1–T2a", "Favourable intermediate: GG1 PSA 10–20, or GG2 PSA < 10", "Unfavourable intermediate: GG2 PSA 10–20 or T2b–c, GG3, or ≥ 50% cores", "High: PSA > 20, GG4–5 or ≥ T3"],
  "Treatment decisions in clinically localised prostate cancer.",
  "Very low risk needs cores and PSA density; without them low risk is shown.");
TOOL_INFO["aua-mibc"] = i("AUA/ASCO/ASTRO/SUO 2017 (amended 2020) guideline for non-metastatic MIBC (muscle-invasive bladder cancer), starting with cisplatin eligibility.",
  "Tick any cisplatin-ineligibility criterion present.",
  ["Any criterion: cisplatin-ineligible → cystectomy without delay", "None: cisplatin-based neoadjuvant chemotherapy, then cystectomy within 12 weeks"],
  "cT2–T4a N0 M0 urothelial bladder cancer.",
  "Guideline summary; individualise to the patient.");
TOOL_INFO["mekhail-motzer"] = i("Mekhail (Cleveland Clinic) extension of the Motzer score for metastatic RCC, adding prior radiotherapy and ≥ 2 metastatic sites.",
  "Tick each risk factor present (1 point each).",
  ["0–1: favourable, median OS about 28 months", "2: intermediate, about 14 months", "≥ 3: poor, about 7 months"],
  "Prognosis in metastatic RCC.",
  "Derived before modern immunotherapy.");
TOOL_INFO["eau-mibc-metastatic"] = i("EAU (European Association of Urology) 2023 guideline for muscle-invasive and metastatic bladder cancer.",
  "Read the summary points by stage.",
  ["Non-metastatic: neoadjuvant cisplatin + cystectomy, or trimodality therapy", "Metastatic first line: platinum chemotherapy then avelumab maintenance", "EAU 2024+: enfortumab vedotin + pembrolizumab preferred first line"],
  "Staging and treatment planning in MIBC and metastatic bladder cancer.",
  "Guideline summary; check the latest EAU update.");
TOOL_INFO["rad-cockcroft-gault"] = TOOL_INFO["cockcroft-gault"];
TOOL_INFO["rad-sins"] = TOOL_INFO["sins"];
TOOL_INFO["rad-catch"] = TOOL_INFO["catch"];
TOOL_INFO["rad-nexus-ii-peds"] = TOOL_INFO["nexus-ii-peds"];
TOOL_INFO["rad-fuhrman-grade"] = TOOL_INFO["fuhrman-grade"];
TOOL_INFO["mdrd-gfr"] = i("MDRD (Modification of Diet in Renal Disease) 4-variable IDMS (isotope dilution mass spectrometry) equation: eGFR = 175 × Cr^−1.154 × age^−0.203 (× 0.742 female, × 1.212 Black).",
  "Enter sex, age and standardised creatinine (mg/dL; divide µmol/L by 88.4). Race is optional.",
  ["G1 ≥ 90", "G2 60–89", "G3a 45–59", "G3b 30–44", "G4 15–29", "G5 < 15 (mL/min/1.73 m²)"],
  "Chronic kidney disease staging and contrast-risk screening.",
  "Not for AKI; less accurate above 60 (CKD-EPI preferred). The race coefficient is no longer recommended in many settings.");
TOOL_INFO["ich-score"] = i("ICH (Intracerebral Hemorrhage) score predicts 30-day mortality from GCS (Glasgow Coma Scale), age, volume, IVH (intraventricular haemorrhage) and infratentorial origin.",
  "Choose the GCS band and tick each feature present. Volume can be measured with ABC/2.",
  ["0: 0%", "1: 13%", "2: 26%", "3: 72%", "4: 97%", "5: 100%", "6: about 100% (30-day mortality)"],
  "Spontaneous intracerebral haemorrhage at presentation.",
  "Do not use alone to limit or withdraw care.");
TOOL_INFO["oakland"] = i("Oakland score predicts safe discharge in LGIB (lower gastrointestinal bleeding) from age, sex, previous admission, DRE (digital rectal exam), heart rate, systolic BP and haemoglobin.",
  "Choose the band for each item.",
  ["≤ 8: about 95% probability of safe discharge", "> 8: higher risk of rebleeding, transfusion, intervention, readmission or death"],
  "Adults presenting with lower GI bleeding.",
  "Use with clinical judgement; not for upper GI bleeding.");
TOOL_INFO["mehran"] = i("Mehran score predicts CIN (contrast-induced nephropathy) after PCI (percutaneous coronary intervention).",
  "Tick each risk factor, enter the contrast volume (1 point per 100 mL) and choose the eGFR band.",
  ["≤ 5: low, CIN 7.5%, dialysis 0.04%", "6–10: moderate, CIN 14.0%, dialysis 0.12%", "11–15: high, CIN 26.1%, dialysis 1.09%", "≥ 16: very high, CIN 57.3%, dialysis 12.6%"],
  "Planning or reviewing coronary angiography / PCI.",
  "CIN: creatinine rise ≥ 25% or ≥ 0.5 mg/dL within 48 h. The original paper also allows creatinine > 1.5 mg/dL (4 points) in place of eGFR.");
TOOL_INFO["mayo-spn"] = i("Mayo Clinic model for malignancy probability of an SPN (solitary pulmonary nodule), with optional Herder update using FDG-PET (fluorodeoxyglucose positron emission tomography) uptake.",
  "Enter age and diameter, tick each risk feature, and add PET uptake if done.",
  ["< 2%: watchful waiting with CT follow-up", "2–70%: biopsy or further testing", "> 70%: surgical resection"],
  "Indeterminate solitary nodules 4–30 mm on chest imaging.",
  "Exclude prior lung cancer and extrathoracic cancer within 5 years.");
TOOL_INFO["nexus-head-ct"] = i("NEXUS II (National Emergency X-Radiography Utilization Study) head CT instrument for adults with blunt head trauma.",
  "Tick each criterion present.",
  ["Any present: head CT indicated", "None: low risk, CT can be avoided"],
  "Adults ≥ 18 y with blunt head trauma within 24 h where CT is being considered.",
  "Clinical judgement overrides the rule; give return precautions.");
TOOL_INFO["radiation-bed"] = i("BED (biologically effective dose) and EQD2 (equivalent dose in 2 Gy fractions) by the linear-quadratic model.",
  "Enter dose per fraction, number of fractions and the α/β ratio (10 if blank).",
  ["BED = D × (1 + d / α/β)", "EQD2 = D × (d + α/β) / (2 + α/β)", "α/β: about 10 tumour, 3 late normal tissue, 2 spinal cord, 1.5 prostate", "Example: 60 Gy in 30 fractions, α/β 10 → BED 72 Gy10, EQD2 60 Gy"],
  "Comparing fractionation schedules and summing courses.",
  "Less reliable above about 8–10 Gy per fraction (SBRT). For several courses, add BED or EQD2 using the same α/β.");
TOOL_INFO["abc-2"] = i("ABC/2 estimates ICH (intracerebral haemorrhage) volume on CT: A × B × C / 2 (÷ 3 for irregular shapes), where C = weighted slices × slice thickness.",
  "Measure A and B on the slice with the largest bleed; count slices (≥ 75% of largest area = 1, 25–75% = 0.5, < 25% = 0); enter slice thickness in mm.",
  ["≥ 30 mL: +1 on the ICH score", "FUNC bands: < 30 / 30–60 / > 60 mL", "> 60 mL with GCS ≤ 8: very high 30-day mortality"],
  "Intracerebral haemorrhage on non-contrast CT.",
  "Overestimates irregular or warfarin-related bleeds unless the ÷ 3 divisor is used.");
TOOL_INFO["aspects"] = i("ASPECTS (Alberta Stroke Program Early CT Score) subtracts 1 point from 10 for each MCA (middle cerebral artery) region with early ischaemic change.",
  "Tick each of the 10 regions with early ischaemic change on non-contrast CT.",
  ["10: normal", "≥ 8 vs < 8: validated dichotomy", "≤ 7: poor outcome and higher sICH risk", "≥ 6: common thrombectomy threshold", "0: whole MCA territory"],
  "Anterior circulation ischaemic stroke, for thrombolysis and thrombectomy decisions.",
  "MCA territory only; inter-rater variability is significant.");
TOOL_INFO["villalta"] = i("Villalta scale grades PTS (post-thrombotic syndrome) from 5 symptoms and 6 signs, each 0–3, plus venous ulcer.",
  "Score each item in the affected leg at least 3–6 months after DVT; tick ulcer if present.",
  ["0–4: no PTS", "5–9: mild", "10–14: moderate", "≥ 15 or any venous ulcer: severe"],
  "Follow-up after deep vein thrombosis.",
  "Score is not specific to PTS; other venous disease can raise it.");
TOOL_INFO["denver-bcvi"] = i("Modified Denver criteria select blunt trauma patients for BCVI (blunt cerebrovascular injury) screening with CTA (CT angiography).",
  "Tick each risk factor; tick signs / symptoms if present.",
  ["Any risk factor: screen with neck CTA", "Signs / symptoms: urgent CTA, consider 4-vessel angiography", "None: screening not mandated"],
  "High-energy blunt trauma.",
  "Not 100% sensitive; image if mechanism or evolving neuro exam is concerning.");
TOOL_INFO["fast-ed"] = i("FAST-ED (Field Assessment Stroke Triage for Emergency Destination) estimates the likelihood of LVO (large vessel occlusion) in the field.",
  "Score facial palsy, arm weakness, speech, eye deviation and denial / neglect.",
  ["≥ 4: high LVO probability, consider a thrombectomy-capable centre", "< 4: lower probability, nearest stroke centre"],
  "Prehospital triage of suspected stroke.",
  "Posterior circulation strokes can score low; do not use to rule out stroke.");
TOOL_INFO["func-score"] = i("FUNC (Functional Outcome in Patients With Primary Intracerebral Hemorrhage) score predicts functional independence (GOS, Glasgow Outcome Scale ≥ 4) at 90 days.",
  "Choose volume, age, location, GCS and pre-ICH cognition. Higher is better.",
  ["0–4: 0%", "5–7: 13%", "8: 42%", "9–10: 66%", "11: 82% functionally independent"],
  "Primary intracerebral haemorrhage, for counselling.",
  "Not to be used alone to limit care.");
TOOL_INFO["ascod"] = i("ASCOD (Atherosclerosis, Small-vessel disease, Cardiac pathology, Other cause, Dissection) phenotypes ischaemic stroke by grading each category.",
  "Choose a grade for each category: 1 potentially causal, 2 uncertain, 3 unlikely but present, 0 absent, 9 work-up insufficient.",
  ["Output string such as A1 S2 C3 O0 D0", "One or more grade 1: potential cause(s)", "No grade 1 or 2 with complete work-up: cryptogenic", "Any 9: incomplete work-up"],
  "Ischaemic stroke classification, especially when the cause is unclear.",
  "Descriptive phenotype; every category is reported so overlapping causes stay visible.");
TOOL_INFO["lent"] = i("LENT score (pleural fluid LDH, ECOG performance status, NLR neutrophil-to-lymphocyte ratio, Tumour type) predicts survival in malignant pleural effusion.",
  "Choose each item; LDH from the first thoracentesis.",
  ["0–1: low risk, median 319 days", "2–4: moderate, 130 days", "5–7: high, 44 days"],
  "Malignant pleural effusion, to plan pleural interventions.",
  "Derived in mixed tumour types; use alongside clinical assessment.");
TOOL_INFO["mcdonald-2010"] = i("2010 revised McDonald criteria for MS (multiple sclerosis) using DIS (dissemination in space) and DIT (dissemination in time) on MRI.",
  "Choose relapsing or progressive presentation, then attacks and lesions, and tick the MRI / CSF findings.",
  ["≥ 2 attacks + ≥ 2 lesions (or 1 + prior attack): MS", "≥ 2 attacks + 1 lesion: needs DIS", "1 attack + ≥ 2 lesions: needs DIT", "1 attack + 1 lesion (CIS): needs DIS and DIT", "PPMS: 1 year progression + 2 of brain lesion, ≥ 2 cord lesions, positive CSF"],
  "Historical comparison; superseded by the 2017 revision.",
  "Only after better explanations are excluded.");
TOOL_INFO["chalice"] = i("CHALICE (Children's Head injury ALgorithm for the prediction of Important Clinical Events) selects children for head CT.",
  "Tick any history, examination or mechanism criterion present.",
  ["Any present: CT head indicated", "None: low risk", "Sensitivity 98%, specificity 87%"],
  "Children < 16 y with head injury.",
  "Derived in the UK; PECARN is more widely validated.");
TOOL_INFO["brain-met-velocity"] = i("BMV (brain metastasis velocity) = new brain metastases per year since initial SRS (stereotactic radiosurgery).",
  "Enter the number of new metastases and the time since initial SRS in years.",
  ["< 4: low, median OS 12.4 months", "4–13: intermediate, 8.2 months", "> 13: high, 4.3 months"],
  "Distant brain failure after SRS, to choose repeat SRS or WBRT (whole-brain radiotherapy).",
  "Prognostic only; consider systemic disease and performance status.");
TOOL_INFO["chip-rule"] = i("CHIP (CT in Head Injury Patients) rule selects adults with minor head injury (GCS 13–15) for CT.",
  "Tick each major and minor criterion present.",
  ["≥ 1 major or ≥ 2 minor: CT indicated", "Otherwise: CT not indicated"],
  "Adults ≥ 16 y with blunt head trauma within 24 h.",
  "Clinical judgement overrides the rule.");
TOOL_INFO["figo-ovarian"] = i("FIGO (International Federation of Gynecology and Obstetrics) 2014 staging for ovarian, fallopian tube and primary peritoneal cancer.",
  "Choose the description that matches the extent of disease.",
  ["I: confined to ovaries / tubes (IA, IB, IC1–3)", "II: pelvic extension (IIA, IIB)", "III: retroperitoneal nodes and/or extrapelvic peritoneum (IIIA1–IIIC)", "IV: distant metastasis (IVA pleural, IVB other)"],
  "Surgical-pathological staging to plan surgery and chemotherapy.",
  "Histological type and grade are recorded separately.");
TOOL_INFO["hat-score"] = i("HAT (Hemorrhage After Thrombolysis) score predicts symptomatic ICH after IV tPA (tissue plasminogen activator).",
  "Choose diabetes / glucose, NIHSS (National Institutes of Health Stroke Scale) band and early CT hypodensity.",
  ["0: 2%", "1: 5%", "2: 10%", "3: 15%", "> 3: 44% symptomatic ICH"],
  "Ischaemic stroke being treated with thrombolysis.",
  "NIHSS bands follow the original paper (15–20 and > 20).");
TOOL_INFO["mcdonald-2017"] = i("2017 McDonald criteria for MS: DIS and DIT by MRI or clinical attacks; CSF-specific oligoclonal bands can substitute for DIT; symptomatic and cortical lesions count.",
  "Choose relapsing or progressive presentation, then attacks and lesions, and tick the findings present.",
  ["≥ 2 attacks + ≥ 2 lesions (or 1 + prior attack): MS", "≥ 2 attacks + 1 lesion: needs DIS", "1 attack + ≥ 2 lesions: needs DIT or oligoclonal bands", "1 attack + 1 lesion: needs DIS and DIT", "PPMS: 1 year progression + 2 of brain lesion, ≥ 2 cord lesions, CSF bands"],
  "Suspected MS or CIS (clinically isolated syndrome).",
  "No better explanation must exist; typical presentation required.");
TOOL_INFO["newsom"] = i("Newsom score (modified Rothrock criteria) identifies adults with non-traumatic chest pain who do not need a chest X-ray.",
  "Tick each criterion present.",
  ["None: low risk, CXR can be omitted (sensitivity 92.9%, NPV 98.4%)", "Any: obtain chest X-ray"],
  "Adult ED patients with non-traumatic chest pain.",
  "Can miss pneumonia or effusion; image if suspicion is high.");
TOOL_INFO["palchak"] = i("Palchak (UC Davis, University of California Davis) rule identifies children at low risk of intracranial injury after blunt head trauma.",
  "Tick each criterion present (scalp haematoma only counts at age ≤ 2 y).",
  ["None: low risk, consider observation", "Any: CT should be strongly considered"],
  "Children < 18 y with blunt head trauma.",
  "PECARN is the most widely validated paediatric rule.");
TOOL_INFO["rads-inhalation"] = i("RADS (Radiologist's Score) grades smoke inhalation lung injury on admission CT: each of 8 quadrants per slice scored 0 normal, 1 interstitial markings, 2 ground-glass, 3 consolidation, averaged per slice.",
  "Add the quadrant scores across all slices read, enter the number of slices and whether bronchoscopy was positive.",
  ["Per-slice RADS 0–24", "RADS > 8 with positive bronchoscopy: about 12.7-fold higher odds of pneumonia, ALI/ARDS or death"],
  "Burn patients with suspected inhalation injury.",
  "Use with bronchoscopy, ABG and clinical findings; not a stand-alone decision tool.");
TOOL_INFO["wisconsin-facial-ct"] = i("Wisconsin criteria (Sitzman 2011) identify trauma patients who need maxillofacial CT.",
  "Tick each criterion present.",
  ["Any present: obtain maxillofacial CT", "None: dedicated facial CT can usually be avoided"],
  "Trauma patients being assessed for facial injury.",
  "Not the Wisconsin cervical spine rule; use clinical judgement.");
for (const id of ["steroid-conversion", "curb-65", "berg-balance", "sins", "go-far", "katz-adl", "lansky", "ssign"]) TOOL_INFO[`pal-${id}`] = TOOL_INFO[id];
TOOL_INFO["dasi"] = i("DASI (Duke Activity Status Index): 12 yes/no activity questions estimating peak VO2 (0.43 × DASI + 9.6) and METs (metabolic equivalents).",
  "Tick each activity the patient can do.",
  ["Range 0–58.2", "Higher = better functional capacity", "< 4 METs: poor functional capacity (preoperative risk)"],
  "Preoperative assessment and functional capacity in heart and lung disease.",
  "Self-reported; may overestimate capacity.");
TOOL_INFO["charlson"] = i("CCI (Charlson Comorbidity Index) weights age and 16 comorbidities to estimate 10-year survival (0.983^(e^(0.9 × CCI))).",
  "Choose the age band, tick each condition, and choose one level for liver disease, diabetes and solid tumour.",
  ["CCI 0: about 98% 10-year survival", "2: about 90%", "4: about 53%", "≥ 6: about 2%"],
  "Estimating long-term prognosis and comorbidity burden.",
  "AIDS weight is from pre-ART data. Never score both levels of liver disease or diabetes.");
TOOL_INFO["anc"] = i("ANC (Absolute Neutrophil Count) = 10 × WBC (×10³/µL) × (% segmented neutrophils + % bands).",
  "Enter WBC in thousands (8.4, not 8400) and the neutrophil and band percentages.",
  ["> 7,700: neutrophilia", "1,500–7,700: normal", "1,000–1,500: mild neutropenia", "500–999: moderate", "< 500: severe"],
  "Fever in patients on chemotherapy and other suspected neutropenia.",
  "Some populations have benign lower counts (e.g. Duffy-null).");
TOOL_INFO["cows"] = i("COWS (Clinical Opiate Withdrawal Scale): 11 signs and symptoms of opioid withdrawal.",
  "Choose the level for each item at the time of assessment.",
  ["< 5: no active withdrawal", "5–12: mild", "13–24: moderate", "25–36: moderately severe", "> 36: severe"],
  "Assessing withdrawal and timing buprenorphine induction.",
  "Some items reflect other illnesses (fever, anxiety); interpret in context.");
TOOL_INFO["clinical-frailty"] = i("CFS (Clinical Frailty Scale) from the CSHA (Canadian Study of Health and Aging): the original 7-point scale or the 9-point scale, with ED survival by CTAS (Canadian Triage and Acuity Scale).",
  "Choose the setting, then the level that best fits the patient's state about 2 weeks before illness.",
  ["7-point CFS 1–3: 89% survival at 30 months", "7-point CFS 6–7: 60%", "9-point, CTAS 1–2, CFS 1–4: 99% 30-day survival", "9-point, CTAS 1–2, CFS 7–9: 47%", "9-point, CTAS 3–5, CFS 1–4: 95%", "9-point, CTAS 3–5, CFS 7–9: 68%"],
  "Older adults in hospital, ED and clinic, for prognosis and care planning.",
  "Rate baseline function, not the acute illness. Not validated in younger people with stable disabilities.");
TOOL_INFO["ecog-ps"] = i("ECOG (Eastern Cooperative Oncology Group) performance status grades function 0–5.",
  "Choose the description that fits.",
  ["0 fully active", "1 light work", "2 self-care, up > 50%", "3 > 50% in bed", "4 bedbound", "5 dead", "Karnofsky: 0 ≈ 90–100, 1 ≈ 70–80, 2 ≈ 50–60"],
  "Oncology treatment decisions and trial eligibility.",
  "Clinician-rated; patients often rate themselves better.");
TOOL_INFO["ipi-dlbcl"] = i("IPI (International Prognostic Index) and R-IPI (revised, rituximab era) for DLBCL (diffuse large B-cell lymphoma).",
  "Tick each adverse factor.",
  ["R-IPI 0: very good, 4-year OS 94%", "R-IPI 1–2: good, 79%", "R-IPI 3–5: poor, 55%", "IPI groups shown for comparison"],
  "Newly diagnosed DLBCL.",
  "IPI 'high' shows higher OS than 'high-intermediate' in the R-CHOP-era figures as printed; R-IPI is recommended.");
TOOL_INFO["karnofsky"] = i("KPS (Karnofsky Performance Status) rates function from 100 (normal) to 0 (dead).",
  "Choose the description that fits.",
  ["80–100: able to work", "50–70: unable to work, lives at home with help", "0–40: unable to care for self", "ECOG: 90–100 → 0, 70–80 → 1, 50–60 → 2, 30–40 → 3, 10–20 → 4"],
  "Oncology prognosis and treatment tolerance; hospice eligibility.",
  "Lower KPS means poorer tolerance of therapy and shorter survival.");
TOOL_INFO["west-haven"] = i("West Haven criteria grade HE (hepatic encephalopathy) from minimal (0) to coma (4).",
  "Choose the clinical picture that fits.",
  ["0–1: covert HE", "2–4: overt HE", "3–4: usually inpatient / ICU care, assess airway"],
  "Cirrhosis or liver failure with altered mental status.",
  "Exclude other causes of confusion (sepsis, hypoglycaemia, bleeding, drugs).");
TOOL_INFO["alc"] = i("ALC (Absolute Lymphocyte Count) = WBC × 1000 × % lymphocytes; predicts CD4 count in HIV.",
  "Enter WBC in thousands and the lymphocyte percentage.",
  ["< 1,000: CD4 likely < 200", "1,000–2,000: cannot predict", "> 2,000: CD4 likely > 200"],
  "Estimating immune status when CD4 is not available.",
  "Not a substitute for a CD4 count.");
TOOL_INFO["painad"] = i("PAINAD (Pain Assessment in Advanced Dementia): 5 observed behaviours, each 0–2.",
  "Observe for about 5 minutes and choose the level for each item.",
  ["0: no pain", "1–3: mild", "4–6: moderate", "7–10: severe"],
  "Pain assessment in people with advanced dementia who cannot self-report.",
  "Distress from other causes can raise the score; reassess after treatment.");
TOOL_INFO["rdos"] = i("RDOS (Respiratory Distress Observation Scale): 8 observed signs of respiratory distress.",
  "Observe and choose the level for each sign.",
  ["0–2: no distress", "3: mild", "4–6: moderate", "≥ 7: severe"],
  "Patients who cannot report dyspnoea, especially near end of life; titrating opioids.",
  "Not validated in infants or with neuromuscular paralysis.");
TOOL_INFO["sokal"] = i("Sokal index for CML (chronic myeloid leukaemia) from age, spleen size, platelets and blasts at diagnosis.",
  "Enter values at diagnosis, before treatment.",
  ["< 0.8: low risk", "0.8–1.2: intermediate", "> 1.2: high"],
  "Prognosis at CML diagnosis.",
  "Survival figures are pre-imatinib; ELTS score is preferred with TKIs.");
TOOL_INFO["scorten"] = i("SCORTEN (Severity-of-Illness Score for Toxic Epidermal Necrolysis) predicts mortality in SJS/TEN (Stevens-Johnson syndrome / toxic epidermal necrolysis); Re-SCORTEN adds 2 points if RDW/Hb ≥ 1.19.",
  "Tick each factor within 24 h of admission; add RDW and haemoglobin for Re-SCORTEN.",
  ["0–1: about 3.2%", "2: 12.1%", "3: 35.3%", "4: 58.3%", "≥ 5: about 90%"],
  "SJS/TEN at admission, to guide burn unit or ICU care.",
  "Recalculate on day 3 for better accuracy.");
TOOL_INFO["esas-r"] = i("ESAS-r (Edmonton Symptom Assessment System-revised): 9 patient-rated symptoms, each 0–10.",
  "Ask the patient to rate each symptom now.",
  ["Total 0–90; physical 0–60; emotional 0–20", "Per item: 0 none · 1–3 mild · 4–6 moderate · 7–10 severe"],
  "Routine symptom screening in palliative care and oncology.",
  "The trend over time matters more than one value.");
TOOL_INFO["pmr-acr-eular"] = i("2012 ACR/EULAR (American College of Rheumatology / European League Against Rheumatism) classification criteria for PMR (polymyalgia rheumatica).",
  "Confirm the entry criteria, then tick each item; tick ultrasound done to include the ultrasound items.",
  ["Without ultrasound: ≥ 4 of 6 = PMR", "With ultrasound: ≥ 5 of 8 = PMR"],
  "Patients ≥ 50 with new bilateral shoulder pain and raised inflammatory markers.",
  "Classification, not diagnostic criteria.");
TOOL_INFO["gap-ipf"] = i("GAP index (Gender, Age, Physiology) stages IPF (idiopathic pulmonary fibrosis) mortality.",
  "Choose sex, age, FVC and DLCO bands.",
  ["0–3: stage I, 1-year mortality 5.6%", "4–5: stage II, 16.2%", "6–8: stage III, 39.2%"],
  "Prognosis in idiopathic pulmonary fibrosis.",
  "Derived before antifibrotic therapy.");
TOOL_INFO["abbey-pain"] = i("Abbey Pain Scale: 6 observed indicators of pain in dementia, each 0–3.",
  "Observe the patient and choose the level for each item.",
  ["0–2: no pain", "3–7: mild", "8–13: moderate", "≥ 14: severe"],
  "People with dementia who cannot verbalise pain.",
  "Reassess about 1 hour after an intervention.");
TOOL_INFO["asco-her2-negative"] = i("ASCO (American Society of Clinical Oncology) 2021 guideline, with 2022 and 2023 updates, for chemotherapy and targeted therapy in HER2-negative or unknown advanced breast cancer.",
  "Choose TNBC or HR+, then the biomarkers, prior lines and disease tempo.",
  ["TNBC PD-L1+: checkpoint inhibitor + chemotherapy first line", "Germline BRCA: PARP inhibitor", "≥ 2 prior lines: sacituzumab govitecan", "HER2-low after ≥ 1 chemotherapy: trastuzumab deruxtecan", "Single-agent rather than combination unless visceral crisis"],
  "Metastatic HER2-negative breast cancer treatment planning.",
  "Guideline summary; individualise and discuss goals of care early.");
TOOL_INFO["c-diva"] = i("C-DIVA (Comprehensive Difficult IV Access) score predicts difficult peripheral IV access.",
  "Choose the level for vein visibility, palpability, access history and clinical factors.",
  ["0–3: low risk", "4–5: medium, competent practitioner / vascular access service", "6–8: high, consider CVC or IO"],
  "Before peripheral IV cannulation.",
  "MDCalc's listed reference is the A-DIVA paper.");
TOOL_INFO["du-bois-ipf"] = i("du Bois score predicts 1-year mortality in IPF from age, respiratory hospitalisation, FVC and 24-week FVC change.",
  "Choose each item.",
  ["0–4: < 2%", "8–14: 2–5%", "16–21: 5–10%", "22–29: 10–20%", "30–43: 20–60%", "44–49: 60–80%", "> 50: > 80%"],
  "Prognosis in idiopathic pulmonary fibrosis.",
  "Totals 46 and 50 have no confirmed band in the source.");
TOOL_INFO["iwg2-alzheimer"] = i("IWG-2 (International Working Group 2) criteria for typical Alzheimer's disease: amnestic phenotype plus an in-vivo biomarker.",
  "Tick any exclusion, then the Part A and Part B items present.",
  ["No exclusion + both Part A + ≥ 1 Part B: typical AD", "Any exclusion: not typical AD"],
  "Specialist diagnosis of Alzheimer's disease.",
  "Atypical, mixed and preclinical AD need separate IWG-2 rules.");
TOOL_INFO["malt-ipi"] = i("MALT-IPI (Mucosa-Associated Lymphoid Tissue lymphoma International Prognostic Index): age ≥ 70, raised LDH, stage III–IV.",
  "Tick each factor.",
  ["0: low, 5-year OS 96.7%", "1: intermediate, 81.7%", "≥ 2: high, 64.9%"],
  "Newly diagnosed MALT lymphoma.",
  "Derived in the IELSG-19 trial population.");
TOOL_INFO["manchester-sclc"] = i("Manchester score for SCLC (small cell lung cancer) from 6 pre-treatment factors.",
  "Tick each adverse factor.",
  ["0–1: good, 2-year survival 16.2%", "2–3: medium, 2.5%", "≥ 4: poor, 0%"],
  "Prognosis in small cell lung cancer.",
  "Historical survival figures (1979–1985 regimens).");
TOOL_INFO["nincds-adrda"] = i("NINCDS-ADRDA (National Institute of Neurological and Communicative Disorders and Stroke / Alzheimer's Disease and Related Disorders Association) 1984 criteria for Alzheimer's disease.",
  "Tick the probable criteria P1–P6, histopathology if available, or the possible criteria S1–S3.",
  ["All P1–P6: probable AD", "Probable + histopathology: definite AD", "S1–S3 (not probable): possible AD", "Sensitivity about 83%, specificity about 84%"],
  "Clinical diagnosis of Alzheimer's disease.",
  "Older criteria; newer ones (NIA-AA, IWG-2) include biomarkers.");
TOOL_INFO["nvps"] = i("NVPS (Nonverbal Pain Scale): 5 observed items, each 0–2, for patients unable to speak.",
  "Choose the level for each item.",
  ["0–2: no pain", "3–6: moderate", "7–10: severe", "≥ 3: consider analgesia; reassess about every 4 h"],
  "ICU, sedated or ventilated patients who cannot report pain.",
  "Correct sepsis, hypovolaemia and hypoxia before attributing changes to pain.");
for (const id of ["steroid-conversion", "pram", "pediatric-asthma-score", "kawasaki", "api", "pass", "sjogren-acr-eular", "mapi", "immunization-schedule", "idsa-influenza", "pars", "rse", "scorma"]) TOOL_INFO[`all-${id}`] = TOOL_INFO[id];
TOOL_INFO["hscore"] = i("HScore: 9 weighted clinical and laboratory features giving the probability of reactive hemophagocytic syndrome (secondary HLH).",
  "Choose the band for each item; map measured values into the bands shown.",
  ["Range 0–337", "≤ 90: < 1%", "169: best cut-off (sensitivity 93%, specificity 86%)", "≥ 241: > 99%"],
  "Suspected secondary HLH in adults (infection, malignancy, autoimmune disease).",
  "Derived in adults; not validated for primary (familial) HLH or children.");
TOOL_INFO["sledai-2k"] = i("SLEDAI-2K (Systemic Lupus Erythematosus Disease Activity Index 2000): 24 weighted features present in the last 10 days.",
  "Tick each feature present in the last 10 days.",
  ["Range 0–105", "≥ 3–4: active disease linked to the need to increase therapy", "Higher = more active disease"],
  "Tracking SLE activity at clinic visits and in trials.",
  "Exclude other causes for each item. Severity within an item is not captured.");
TOOL_INFO["pen-fast"] = i("PEN-FAST: three questions on the penicillin allergy history (Five years, Anaphylaxis/angioedema or SCAR, Treatment required).",
  "Answer the three questions; choose Yes when the answer is unknown where offered.",
  ["0: < 1% chance of a positive test", "1–2: 5%", "3: 20%", "4–5: 50%", "< 3: low risk (NPV 96%)"],
  "Adults with a reported penicillin allergy, to find candidates for direct oral challenge.",
  "Not for patients with a history of SJS/TEN, DRESS or other severe delayed reactions, who need specialist review.");
TOOL_INFO["pasi"] = i("PASI (Psoriasis Area and Severity Index) = sum over 4 body regions of (erythema + induration + desquamation) × area score × region weight (0.1/0.2/0.3/0.4).",
  "For each region, grade the three signs 0–4 and choose the area affected (palm without fingers ≈ 1% BSA).",
  ["Range 0–72", "PASI 75/90/100 = 75/90/100% reduction from baseline"],
  "Measuring psoriasis severity and response to treatment.",
  "Insensitive in mild disease; does not capture symptoms or quality of life.");
TOOL_INFO["easi"] = i("EASI (Eczema Area and Severity Index) = sum over 4 body regions of (redness + thickness + scratching + lichenification) × area score × region multiplier.",
  "Choose the age group, then grade the four signs 0–3 and the area affected for each region.",
  ["Range 0–72", "Higher = more severe atopic dermatitis", "Age 0–7 y uses head/neck 0.2 and lower limbs 0.3"],
  "Measuring atopic dermatitis severity and response to treatment.",
  "Signs only; does not include itch or sleep loss.");
TOOL_INFO["regiscar"] = i("RegiSCAR score: 10 clinical, laboratory and course features that classify a suspected DRESS case.",
  "Choose the answer for each item; unknown answers score as shown.",
  ["< 2: no case", "2–3: possible", "4–5: probable", "> 5: definite"],
  "Suspected drug reaction with eosinophilia and systemic symptoms.",
  "Some items (resolution ≥ 15 days) are only known later; rescore as the course evolves.");
TOOL_INFO["slicc-2012"] = i("SLICC 2012 criteria: SLE is classified by biopsy-proven lupus nephritis with ANA or anti-dsDNA (route A), or ≥ 4 criteria including ≥ 1 clinical and ≥ 1 immunological (route B).",
  "Tick each criterion ever present; they need not be present at the same time.",
  ["Route A: nephritis on biopsy + ANA or anti-dsDNA", "Route B: ≥ 4 of 17, with ≥ 1 of 11 clinical and ≥ 1 of 6 immunological"],
  "Classifying SLE for research and supporting a clinical diagnosis.",
  "Classification criteria, not diagnostic criteria; exclude other causes for each item.");
TOOL_INFO["ice-score"] = i("ICE (Immune Effector Cell Encephalopathy) score: a 10-point screen of orientation, naming, commands, writing and attention.",
  "Tick each item done correctly and choose how many of 3 objects are named.",
  ["10: no impairment", "7–9: ICANS grade 1 domain", "3–6: grade 2", "0–2: grade 3 (4 if unarousable)"],
  "Neurological checks during CAR T-cell and other immune effector cell therapy.",
  "Feeds into ICANS grading with level of consciousness, seizures, motor findings and cerebral oedema.");
TOOL_INFO["aih-score"] = i("Revised Original Score (IAIHG 1999) for autoimmune hepatitis: weighted clinical, serological and histological features, before or after treatment.",
  "Choose each item; tick the histology findings; the −5 counts only when interface hepatitis, lymphoplasmacytic infiltrate and rosetting are all absent.",
  ["Pre-treatment: > 15 definite, 10–15 probable, < 10 unlikely", "Post-treatment: > 17 definite, 12–17 probable, < 12 unlikely"],
  "Suspected autoimmune hepatitis, especially atypical or overlap cases.",
  "Designed for research; the simplified 2008 score is easier at the bedside.");
TOOL_INFO["uas"] = i("UAS (Urticaria Activity Score): daily wheal score (0–3) + itch score (0–3); UAS7 is the sum over 7 consecutive days.",
  "Choose today's wheal and itch levels, or enter a UAS7 total.",
  ["Daily 0–6 · UAS7 0–42", "UAS7 cut-off 11 (sensitivity 74%, specificity 86%)", "Practice bands: 0 free, 1–6 well controlled, 7–15 mild, 16–27 moderate, 28–42 severe"],
  "Chronic spontaneous urticaria activity and treatment response.",
  "Patient-rated; the practice bands are not part of the MDCalc tool.");
TOOL_INFO["respiratory-score-asthma"] = i("Respiratory Score (Seattle Children's): respiratory rate for age + retractions + dyspnoea + wheezing.",
  "Choose the age band, enter the respiratory rate, and grade the other three items.",
  ["1–4: low", "5–8: moderate", "9–12: high"],
  "Children with acute asthma on an asthma pathway.",
  "The respiratory rate item always scores at least 1, so the minimum total is 1.");
TOOL_INFO["rema"] = i("REMA (Spanish Network on Mastocytosis) score predicts clonal mast cell disease from sex, symptoms during episodes, and baseline tryptase.",
  "Choose each item.",
  ["Range −4 to 7", "< 2: low probability", "≥ 2: high probability; consider bone marrow study"],
  "Patients with mast cell activation symptoms (e.g. anaphylaxis) without skin lesions, before bone marrow biopsy.",
  "Not for patients with mastocytosis in the skin.");
TOOL_INFO["icans"] = i("ICANS (Immune effector Cell-Associated Neurotoxicity Syndrome) ASTCT consensus grade = the most severe of 6 domains.",
  "Choose the finding in each domain not attributable to another cause.",
  ["Grade 0: no ICANS", "1–2: mild to moderate", "3–4: severe to life-threatening", "5: death"],
  "Adults receiving CAR T-cell or other immune effector cell therapy.",
  "Tremor, myoclonus and intracranial haemorrhage are graded by CTCAE, not ICANS.");
TOOL_INFO["maps"] = i("MAPS (Mayo Alliance Prognostic System): SM type, age, platelets, ALP and adverse mutations.",
  "Choose each item.",
  ["≤ 2: low (median OS 198 months)", "3: intermediate-1 (85)", "4: intermediate-2 (36)", "≥ 5: high (12)"],
  "Prognosis in systemic mastocytosis.",
  "Mutation status (ASXL1, RUNX1, NRAS) is needed for the full score.");
TOOL_INFO["airq"] = i("AIRQ (Asthma Impairment and Risk Questionnaire): 7 impairment questions (past 2 weeks) and 3 risk questions (past 12 months).",
  "Tick each question answered yes.",
  ["0–1: well-controlled", "2–4: not well-controlled", "5–10: very poorly controlled"],
  "Asthma control review in patients aged ≥ 12 years.",
  "Self-reported.");
TOOL_INFO["sulf-fast"] = i("SULF-FAST: the PEN-FAST questions applied to a reported sulfonamide antibiotic (trimethoprim-sulfamethoxazole) allergy.",
  "Answer the three questions; choose Yes when the answer is unknown where offered.",
  ["< 3: low risk (< 5% true allergy)", "≥ 3: elevated risk (> 20%)"],
  "Adults with a reported sulfonamide antibiotic allergy, before considering oral challenge.",
  "Not for patients with a history of severe delayed reactions, who need specialist review.");
TOOL_INFO["irae-diabetes"] = i("Immune-related adverse event grade for checkpoint-inhibitor diabetes (CTCAE-style), with ASCO management advice.",
  "Choose the row that fits the symptoms and fasting glucose.",
  ["G1: glucose > 160 mg/dL, mild", "G2: 160–250 or ketosis/T1DM", "G3: 250–500", "G4: > 500"],
  "Patients on immune checkpoint inhibitors with new hyperglycaemia.",
  "Involve the prescribing oncology team in all cases.");
TOOL_INFO["irae-hypothyroidism"] = i("Immune-related adverse event grade for checkpoint-inhibitor hypothyroidism, with ASCO management advice.",
  "Choose the row that fits the TSH and symptoms.",
  ["G1: TSH < 10, asymptomatic", "G2: TSH persistently > 10, moderate symptoms", "G3–4: severe symptoms"],
  "Patients on immune checkpoint inhibitors with thyroid dysfunction.",
  "Involve the prescribing oncology team in all cases.");
TOOL_INFO["irae-hepatitis"] = i("Immune-related adverse event grade for checkpoint-inhibitor hepatitis = the highest grade met by AST/ALT, bilirubin or clinical features, with ASCO advice.",
  "Enter AST, ALT and bilirubin as multiples of the upper limit of normal, and tick any clinical features.",
  ["G1: AST/ALT ≤ 3× ULN or bilirubin ≤ 1.5×", "G2: ≤ 5× or ≤ 3×", "G3: 5–20× or 3–10×", "G4: > 20× or > 10×, or decompensation"],
  "Patients on immune checkpoint inhibitors with raised liver tests.",
  "Exclude other causes (viral, drugs, metastases). Involve the prescribing oncology team.");
TOOL_INFO["irae-pneumonitis"] = i("Immune-related adverse event grade for checkpoint-inhibitor pneumonitis, with ASCO management advice.",
  "Choose the row that fits the symptoms and extent on imaging.",
  ["G1: < 25% of lung, asymptomatic", "G2: 25–50%, symptomatic", "G3: > 50% or oxygen", "G4: life-threatening"],
  "Patients on immune checkpoint inhibitors with new respiratory symptoms or infiltrates.",
  "Exclude infection. Involve the prescribing oncology team.");
TOOL_INFO["irae-nephritis"] = i("Immune-related adverse event grade for checkpoint-inhibitor nephritis from creatinine against baseline, with ASCO management advice.",
  "Enter the current and baseline creatinine, and tick dialysis or life-threatening if present.",
  ["G1: 1.5–2× baseline or rise > 0.3 mg/dL", "G2: 2–3×", "G3: > 3× or > 4.0 mg/dL", "G4: dialysis or life-threatening"],
  "Patients on immune checkpoint inhibitors with rising creatinine.",
  "Look for other causes (contrast, drugs, fluids). Involve the prescribing oncology team.");
TOOL_INFO["i-see"] = i("I-SEE (Index of Severity for Eosinophilic Esophagitis): symptoms and complications, inflammatory features and fibrostenotic features.",
  "Choose each item from the history, endoscopy and histology.",
  ["0: inactive", "1–6: mild", "7–14: moderate", "≥ 15: severe"],
  "Grading EoE severity at diagnosis and follow-up.",
  "Needs recent endoscopy and biopsy findings.");
TOOL_INFO["sm-icc"] = i("ICC (International Consensus Classification, 2022) criteria for systemic mastocytosis: the major criterion alone, or ≥ 3 minor criteria.",
  "Tick the major criterion and each minor criterion present.",
  ["Major alone: meets", "≥ 3 minor: meets", "Otherwise: does not meet"],
  "Suspected systemic mastocytosis after bone marrow or other tissue biopsy.",
  "WHO needs the major criterion plus ≥ 1 minor. Without a KIT mutation (especially with eosinophilia) exclude tyrosine-kinase fusion genes.");
TOOL_INFO["mars"] = i("MARS (Mutation-Adjusted Risk Score): age, haemoglobin, platelets and SRSF2/ASXL1/RUNX1 mutations.",
  "Choose each item.",
  ["0–1: low (OS not reached)", "2: intermediate (OS 4.3 years)", "3–5: high (OS 1.9 years)"],
  "Prognosis in advanced systemic mastocytosis.",
  "Needs mutation testing.");
TOOL_INFO["piama"] = i("PIAMA (Prevention and Incidence of Asthma and Mite Allergy) risk score predicts asthma at school age in preschool children with asthma-like symptoms.",
  "Choose each item.",
  ["≤ 7: ≤ 5% risk", "8–15: 6–22%", "≥ 16: 25–60%"],
  "Preschool children with wheeze or dyspnoea.",
  "Derived in a Dutch birth cohort.");
TOOL_INFO["sm-who"] = i("WHO (5th edition) criteria for systemic mastocytosis: the major criterion with ≥ 1 minor, or ≥ 3 minor criteria.",
  "Tick the major criterion and each minor criterion present.",
  ["Major + ≥ 1 minor: meets", "≥ 3 minor: meets", "Otherwise: does not meet"],
  "Suspected systemic mastocytosis after bone marrow or other tissue biopsy.",
  "ICC accepts the major criterion alone. Adjust tryptase for hereditary α-tryptasaemia.");
for (const [id, src] of [["bmi-bsa", "bmi-bsa"], ["pregnancy-due-dates", "pregnancy-due-dates"], ["bishop", "bishop"], ["basal-energy", "basal-energy"], ["cage", "cage"], ["apgar", "apgar"], ["vbac-flamm", "vbac-flamm"], ["periop-anticoagulation", "periop-anticoagulation"], ["asco-her2-negative", "asco-her2-negative"], ["figo-ovarian", "figo-ovarian"], ["iut-volume", "iut-volume"], ["rhig-dose", "rhig-dose"]]) TOOL_INFO[`ob-${id}`] = TOOL_INFO[src];
TOOL_INFO["geneva-revised"] = i("Revised Geneva score: 8 weighted clinical items giving the pretest probability of pulmonary embolism, with no gestalt item.",
  "Tick each item present and choose the heart-rate band.",
  ["0–3: low (consider PERC)", "4–10: intermediate (D-dimer)", "11–22: high (CTPA)"],
  "Suspected PE in outpatients and ED patients.",
  "Not validated as a stand-alone tool in pregnancy; consider pregnancy-adapted YEARS.");
TOOL_INFO["aa-gradient"] = i("A-a gradient = alveolar PAO2 − arterial PaO2, where PAO2 = FiO2 × (Patm − 47) − PaCO2 / 0.8.",
  "Enter FiO2 and the ABG values; atmospheric pressure defaults to 760 mmHg. Add age for the expected gradient (age / 4 + 4).",
  ["Above expected: V/Q mismatch, shunt or diffusion defect", "Normal with hypoxaemia: hypoventilation or low inspired O2"],
  "Working up hypoxaemia.",
  "Less reliable at high FiO2.");
TOOL_INFO["epds"] = i("EPDS (Edinburgh Postnatal Depression Scale): 10 self-rated items about the past 7 days.",
  "Choose the answer closest to how the patient has felt in the past 7 days.",
  ["< 10: negative", "≥ 10: positive, refer for evaluation", "Item 10 ≥ 1: same-day safety assessment"],
  "Screening in pregnancy and after birth.",
  "A screen, not a diagnosis; does not screen for bipolar disorder or psychosis.");
TOOL_INFO["vbac-mfmu"] = i("MFMU VBAC calculator (2021, race-free): logistic model of age, pre-pregnancy weight, height, prior arrest disorder, obstetric history and treated chronic hypertension.",
  "Enter the measurements and choose the obstetric history.",
  ["Output: predicted chance of successful VBAC (%)"],
  "Counselling on trial of labour after one low transverse caesarean (term singleton).",
  "Supports counselling; does not decide eligibility.");
TOOL_INFO["puqe"] = i("PUQE (Pregnancy-Unique Quantification of Emesis): nausea duration, vomiting and retching in the last 12 hours.",
  "Choose each of the three items.",
  ["≤ 6: mild", "7–12: moderate", "≥ 13: severe"],
  "Nausea and vomiting of pregnancy.",
  "PUQE-24 (24-hour recall) is a different version.");
TOOL_INFO["rmi-ovarian"] = i("RMI (Risk of Malignancy Index, RMI III) = ultrasound score U × menopausal score M × CA-125.",
  "Tick the ultrasound features, choose menopausal status and enter CA-125.",
  ["U = 1 (0–1 features) or 3 (≥ 2)", "M = 1 premenopausal or 3 postmenopausal", "≥ 200: high risk"],
  "Triage of adnexal masses before surgery.",
  "Not validated in pregnancy or children. NICE uses RMI I ≥ 250.");
TOOL_INFO["iota-simple"] = i("IOTA Simple Rules risk model: 5 benign and 5 malignant ultrasound features plus the type of centre, giving the risk of malignancy.",
  "Tick each ultrasound feature present and whether the scan was done at an oncology centre.",
  ["< 1%: very low", "1–10%: low", "10–30%: intermediate", "≥ 30%: high"],
  "Adnexal masses on transvaginal ultrasound with colour Doppler.",
  "Needs IOTA terminology; assess the most complex mass.");
TOOL_INFO["reid-colposcopic"] = i("RCI (Reid's Colposcopic Index): margin, colour, vessels and iodine staining, each 0–2.",
  "Choose the finding that fits for each item.",
  ["0–2: HPV or CIN 1", "3–4: CIN 1 or 2", "5–8: CIN 2 or 3"],
  "Grading cervical lesions at colposcopy.",
  "Biopsy remains the reference.");
TOOL_INFO["modified-bishop"] = i("Modified Bishop score: dilation (0/2/4/6), cervical length instead of effacement, station, position and consistency, plus clinical modifiers.",
  "Choose each cervical item, enter prior vaginal deliveries and tick any modifiers.",
  ["≤ 5: unfavourable", "6–7: indeterminate", "≥ 8: favourable"],
  "Assessing the cervix before induction of labour.",
  "Bands are taken from the original Bishop score.");
TOOL_INFO["hits"] = i("HITS (Hurt, Insult, Threaten, Scream): 4 questions on how often a partner does each, scored 1–5.",
  "Choose how often for each question; ask in private.",
  ["≤ 10: negative", "> 10: positive (> 11 suggested for men)"],
  "Screening for intimate partner violence.",
  "A negative screen does not exclude abuse.");
TOOL_INFO["aas"] = i("AAS (Abuse Assessment Screen): 5 yes/no questions on emotional, physical and sexual abuse, fear, and abuse in pregnancy.",
  "Tick each question answered yes; ask in private.",
  ["Any yes: positive"],
  "Screening for abuse, including in pregnancy.",
  "If concern continues after a negative screen, ask again later.");
TOOL_INFO["bpp"] = i("BPP (Fetal Biophysical Profile): breathing, movement, tone, amniotic fluid and NST, each 0 or 2.",
  "Choose each item from a 30-minute ultrasound and the NST (it can be skipped only if all ultrasound items score 2).",
  ["10/10, 8/10 with normal fluid or 8/8: normal", "8/10 with low fluid: deliver", "6: possible asphyxia", "4: probable", "0–2: deliver"],
  "Antenatal fetal surveillance.",
  "Interpret with gestational age and the clinical picture.");
TOOL_INFO["hark"] = i("HARK (Humiliation, Afraid, Rape, Kick): 4 yes/no questions about the last year.",
  "Tick each question answered yes; ask only when the patient is alone.",
  ["Any yes: positive"],
  "Screening women for past-year intimate partner violence.",
  "Not validated in men.");
TOOL_INFO["ovat"] = i("OVAT (Ongoing Violence Assessment Tool): 3 yes/no questions and 1 frequency question about the past month.",
  "Tick each yes and choose how often the partner showed no respect.",
  ["Any yes, or 'occasionally' or more: positive"],
  "ED screening for ongoing intimate partner violence.",
  "May miss coercive control.");
TOOL_INFO["swede"] = i("Swede score: aceto uptake, margins/surface, vessels, lesion size and iodine staining, each 0–2.",
  "Choose the finding that fits for each item.",
  ["< 8: biopsy on clinical suspicion", "≥ 8: likely CIN 2+; consider excision at the same visit"],
  "Colposcopy of abnormal cervical screening.",
  "Biopsy thresholds below 8 are debated.");
TOOL_INFO["vaco"] = i("VACO Index: 30-day mortality after COVID-19 from age, sex, Charlson comorbidity and MI/PVD history.",
  "Enter age and sex, and tick or choose each comorbidity.",
  ["< 8.8%: lower", "8.8–16.0%: moderate", "16.1–21.2%: high", "≥ 21.3%: extreme"],
  "Prognosis after a positive COVID-19 test in adults.",
  "Derived early in the pandemic in VA patients; may overestimate current mortality.");
TOOL_INFO["wast"] = i("WAST (Woman Abuse Screening Tool): 2 short-form questions, then 6 more if both short-form answers are the highest option.",
  "Answer the two short-form questions; answer the rest only if prompted.",
  ["< 13: negative", "≥ 13: positive"],
  "Screening women for intimate partner violence.",
  "Ask in private.");
TOOL_INFO["acp-breast-screening"] = i("ACP 2019 guidance on breast cancer screening in average-risk women.",
  "Enter age and answer the two questions.",
  ["40–49: discuss", "50–74: biennial mammography", "≥ 75 or life expectancy ≤ 10 y: stop"],
  "Average-risk women without symptoms.",
  "USPSTF 2024 recommends biennial mammography from 40 to 74.");
for (const [id, about, when] of [
  ["asco-endocrine-hr", "ASCO 2019 guideline on adjuvant endocrine therapy for HR-positive early breast cancer.", "Choosing drug and duration after surgery."],
  ["acep-early-pregnancy", "ACEP 2016 clinical policy on ED evaluation in early pregnancy.", "Symptomatic early pregnancy in the ED."],
  ["esmo-hereditary-crc", "ESMO guideline (ASCO-endorsed) on testing and surveillance for hereditary colorectal cancer syndromes.", "CRC tumour testing and syndrome surveillance."],
  ["acg-liver-pregnancy", "ACG 2016 guideline on liver disease in pregnancy.", "Abnormal liver tests or known liver disease in pregnancy."],
  ["sgo-neoadjuvant-ovarian", "SGO/ASCO 2016 guideline on neoadjuvant chemotherapy for stage IIIC–IV ovarian cancer.", "Choosing primary surgery or neoadjuvant chemotherapy."],
  ["astro-endometrial", "ASTRO 2023 guideline on postoperative radiation therapy for endometrial cancer.", "Adjuvant planning after hysterectomy."]
]) TOOL_INFO[id] = i(about, "Read the key recommendations.", ["Guideline summary, not a score"], when, "Check the full guideline for the strength of each recommendation.");
for (const [id, src] of [["ped-hscore", "hscore"], ["ped-respiratory-score", "respiratory-score-asthma"], ["ped-chalice", "chalice"]]) TOOL_INFO[id] = TOOL_INFO[src];
TOOL_INFO["map"] = i("MAP (mean arterial pressure) = (SBP + 2 × DBP) / 3.", "Enter systolic and diastolic BP.", ["≥ 60 mmHg: generally adequate perfusion", "Adult septic shock target ≥ 65 mmHg", "Children: age-specific targets"], "Haemodynamic monitoring and shock.", "Targets depend on age and the cause.");
TOOL_INFO["mentzer"] = i("Mentzer index = MCV / RBC count.", "Enter MCV (fL) and RBC count (×10¹²/L).", ["< 13: thalassaemia trait more likely", "> 13: iron deficiency more likely", "13: indeterminate"], "Microcytic anaemia.", "Screening only; confirm with iron studies or haemoglobin electrophoresis.");
TOOL_INFO["winters"] = i("Winters' formula: expected PaCO2 = 1.5 × HCO3 + 8 ± 2.", "Enter bicarbonate, and the measured PaCO2 to compare.", ["Within range: appropriate compensation", "Above: added respiratory acidosis", "Below: added respiratory alkalosis"], "Primary metabolic acidosis.", "Not valid for other primary disorders.");
TOOL_INFO["sodium-deficit"] = i("Sodium deficit = total body water × (desired − current sodium); TBW = weight × 0.6 (child or adult male) or 0.5 (adult female).", "Choose sex and age group, then enter weight and sodium values.", ["Output: sodium deficit in mmol", "Raise sodium ≤ 8–10 mmol/L per 24 h"], "Planning hyponatraemia correction.", "Correct for hyperglycaemia first; hypertonic saline only for severe symptoms.");
TOOL_INFO["parkland"] = i("Parkland formula: 4 mL × weight (kg) × %TBSA of lactated Ringer's over 24 h, half in the first 8 h from the burn.", "Enter weight and the partial- plus full-thickness TBSA.", ["Output: 24-h volume and hourly rates"], "Initial burn resuscitation.", "Starting guide only: titrate to urine output; children also need maintenance fluid.");
TOOL_INFO["phoenix-sepsis"] = i("Phoenix Sepsis Score (2024): respiratory, cardiovascular, coagulation and neurological dysfunction in children with suspected infection.", "Choose age, support and vasoactives, then enter the worst values in the first 24 h; missing values score 0.", ["≥ 2 points: sepsis", "Sepsis with cardiovascular ≥ 1: septic shock", "Range 0–13"], "Children < 18 y with suspected infection.", "Replaces the 2005 paediatric SIRS-based definitions.");
TOOL_INFO["ttkg"] = i("TTKG (transtubular potassium gradient) = (urine K × serum osm) / (serum K × urine osm).", "Enter urine and serum potassium and osmolality; add urine sodium to check validity.", ["Normal diet ≈ 8–9", "Hypokalaemia: < 3 non-renal, > 7 renal", "Hyperkalaemia: < 7 suggests low aldosterone effect"], "Working up hypo- or hyperkalaemia.", "Only valid if urine osm > serum osm and urine Na > 25; its creator now advises caution.");
TOOL_INFO["aldrete"] = i("Modified Aldrete Score (MAS): activity, respiration, circulation, consciousness and SpO2, each 0–2; PARSAP adds 5 ambulatory items.", "Choose each MAS item; add the PARSAP items for day-case discharge.", ["MAS ≥ 9: Phase II / ward", "PARSAP ≥ 18: discharge home"], "Recovery after anaesthesia.", "Thresholds vary by institution; check pain, PONV and bleeding separately.");
TOOL_INFO["wound-closure"] = i("Wound closure classification: primary, secondary or tertiary (delayed primary) intention.", "Choose the description that fits the wound.", ["Clean: primary", "Tissue loss: secondary", "Contaminated: tertiary"], "Open, especially traumatic, wounds.", "Surgeon judgement guides type and timing.");
for (const id of ["cockcroft-gault", "steroid-conversion", "cows", "winters", "pawss", "acetaminophen-nac", "cage", "pgcs", "wat-1", "bam", "dast-10", "crafft"]) TOOL_INFO[`tox-${id}`] = TOOL_INFO[id];
TOOL_INFO["qtc"] = i("QTc corrects the QT interval for heart rate: Bazett QT/√RR, Fridericia QT/∛RR, Framingham QT + 154 × (1 − RR), Hodges QT + 1.75 × (HR − 60).", "Enter heart rate and QT (ms), then choose the formula and sex; all four are shown.", ["Normal: ≤ 450 ms men, ≤ 460 ms women", "> 500 ms: high torsades risk", "< 350 ms: short QT"], "QT-prolonging drugs, overdose, electrolyte disturbance.", "Bazett is inaccurate at fast or slow rates; with QRS > 120 ms use the JT interval.");
TOOL_INFO["mme"] = i("MME (morphine milligram equivalents) = dose × doses per day × CDC 2022 conversion factor, summed across opioids.", "Choose up to three opioids and enter dose and doses per day (fentanyl patch: mcg/h only).", ["≥ 50 MME/day: increased overdose risk", "≥ 90 MME/day: substantially higher risk"], "Assessing opioid overdose risk.", "Not for converting between opioids; buprenorphine is excluded.");
TOOL_INFO["gcs"] = i("GCS (Glasgow Coma Scale) = eye (1–4) + verbal (1–5) + motor (1–6).", "Choose the best response for each component; mark not testable when needed.", ["13–15: mild", "9–12: moderate", "3–8: severe"], "Reduced consciousness, head injury, poisoning.", "Report components; a low GCS from opioids or sedatives may be reversible.");
TOOL_INFO["serum-osmolality"] = i("Calculated osmolarity = 2 × Na + glucose/18 + BUN/2.8 (+ ethanol/3.7); osmolal gap = measured − calculated.", "Enter sodium, glucose and BUN; add ethanol and measured osmolality for the gap.", ["Normal osmolality about 275–295", "Gap > 10: unmeasured osmoles"], "Suspected toxic alcohol ingestion.", "A normal gap does not exclude toxic alcohols.");
TOOL_INFO["anion-gap"] = i("Anion gap = Na − (Cl + HCO3); albumin-corrected AG = AG + 2.5 × (4 − albumin); delta ratio = (AG − 12)/(24 − HCO3).", "Enter sodium, chloride and bicarbonate; add albumin (and potassium if your lab includes it).", ["Normal about 3–11", "> 12: high anion gap acidosis", "Delta ratio < 0.4 NAGMA, 0.8–2 pure HAGMA, > 2 added alkalosis"], "Metabolic acidosis, poisoning.", "Reference ranges vary by analyser.");
TOOL_INFO["maddrey"] = i("Maddrey DF = 4.6 × (patient PT − control PT) + bilirubin (mg/dL).", "Enter patient and control prothrombin times and bilirubin.", ["< 32: mild–moderate", "≥ 32: severe; consider steroids"], "Alcoholic hepatitis.", "Reassess steroid response at day 7 with the Lille model.");
TOOL_INFO["abg-analyzer"] = i("Stepwise ABG interpretation: pH, primary disorder, expected compensation, anion gap and A–a gradient.", "Enter pH, PaCO2 and HCO3; add electrolytes, albumin, PaO2, FiO2 and age as available.", ["pH < 7.35 acidaemia; > 7.45 alkalaemia", "Compensation outside range: mixed disorder"], "Any blood gas, including poisoning.", "Interpret with the clinical picture.");
TOOL_INFO["lille"] = i("Lille model: logistic score from age, albumin, day 0 and day 7 bilirubin, creatinine and PT.", "Enter day 0 values and the day 7 bilirubin.", ["< 0.45: steroid responder", "≥ 0.45: non-responder; consider stopping steroids"], "Day 7 of steroids for severe alcoholic hepatitis.", "Albumin in g/L, bilirubin in µmol/L.");
TOOL_INFO["ciwa-b"] = i("CIWA-B: 17 patient-rated and 3 observer-rated items, each 0–4 (item 12 reverse-scored).", "Choose an answer for each item.", ["1–20 mild", "21–40 moderate", "41–60 severe", "61–80 very severe"], "Benzodiazepine withdrawal and tapering.", "Serial scores matter more than one score.");
TOOL_INFO["carg-tt"] = i("CARG-TT (Cancer and Aging Research Group Chemotherapy Toxicity Tool): 11 weighted items predicting grade 3–5 chemotherapy toxicity.", "Tick each item that applies.", ["0–5 low (30%)", "6–9 intermediate (52%)", "10–23 high (83%)"], "Patients ≥ 65 starting chemotherapy.", "Supports, not replaces, geriatric assessment.");
TOOL_INFO["kings-college"] = i("King's College Criteria: pH < 7.30, or INR > 6.5 + creatinine > 3.4 mg/dL + grade III–IV encephalopathy; modified lactate criteria.", "Enter pH, INR, creatinine and encephalopathy grade; add lactates if available.", ["Met: refer urgently for transplant", "Not met: reassess serially"], "Acetaminophen-induced acute liver failure.", "High specificity, modest sensitivity.");
TOOL_INFO["phenytoin-correction"] = i("Corrected phenytoin = measured / (0.2 × albumin + 0.1); with CrCl < 10 or dialysis use 0.1 × albumin.", "Enter the measured level and albumin, and choose renal status.", ["Therapeutic 10–20 mcg/mL", "> 20 toxicity signs"], "Phenytoin levels with low albumin or renal failure.", "Free levels are more reliable in critical illness.");
TOOL_INFO["ort"] = i("ORT (Opioid Risk Tool): 10 risk factors weighted by sex.", "Choose sex and tick each factor present.", ["0–3 low", "4–7 moderate", "≥ 8 high"], "Before long-term opioid therapy.", "Scale monitoring to risk; consider ORT-OUD.");
TOOL_INFO["abic"] = i("ABIC = age × 0.1 + bilirubin × 0.08 + INR × 0.8 + creatinine × 0.3.", "Enter age, bilirubin (mg/dL), INR and creatinine (mg/dL).", ["< 6.71 low", "6.71–8.99 intermediate", "≥ 9 high"], "Alcoholic hepatitis prognosis.", "90-day survival estimates.");
TOOL_INFO["antivenom-crofab"] = i("CroFab (FabAV) unified algorithm for North American pit viper envenomation.", "Choose the current situation to see the vial dose.", ["Initial 4–6 vials (8–12 severe)", "Maintenance 2 vials q6h × 3"], "Crotalid snakebite.", "Not weight-based; Anavip dosing differs. Contact poison control.");
TOOL_INFO["atropine-dosing"] = i("Atropine: initial bolus, doubling every 5 min until atropinised, then an infusion of 10–20% of the loading dose per hour.", "Choose patient type, enter weight (child), the previous dose and whether atropinised.", ["Endpoint: dry chest, HR > 80, SBP > 80"], "Organophosphate or carbamate poisoning.", "Give pralidoxime for organophosphates; watch for atropine toxicity.");
TOOL_INFO["crash"] = i("CRASH score: hematologic (DBP, IADL, LDH, chemotox) and non-hematologic (ECOG, MMSE, MNA, chemotox) subscores.", "Choose each item, with chemotox from the MAX2 index.", ["Combined 0–3 low … ≥ 10 high"], "Patients ≥ 70 starting chemotherapy.", "Chemotox must come from the published MAX2 table.");
TOOL_INFO["digifab"] = i("DigiFab vials = mg ingested × 0.8 / 0.5, or level (ng/mL) × weight / 100; empiric 10 (acute) or 6 (chronic adult) vials.", "Choose the scenario and enter the amount or level and weight.", ["1 vial = 40 mg, binds about 0.5 mg digoxin"], "Life-threatening digoxin toxicity.", "Levels are uninterpretable after Fab; monitor K+.");
TOOL_INFO["dire"] = i("DIRE score: Diagnosis, Intractability, Risk (4 items) and Efficacy, each 1–3.", "Choose one option for each item.", ["7–13: not a suitable candidate", "14–21: may be a good candidate"], "Considering long-term opioid therapy.", "Clinical judgement still applies.");
TOOL_INFO["ethanol-estimate"] = i("Peak level (mg/dL) = grams ingested × 100 / (Vd × weight); grams = volume × % × density.", "Choose the alcohol and enter volume, concentration and weight.", ["Ethanol ≥ 80 mg/dL: US driving limit", "Methanol or ethylene glycol ≥ 20 mg/dL: fomepizole"], "Estimating levels after ingestion.", "Worst-case estimate assuming no metabolism.");
TOOL_INFO["fomepizole"] = i("Fomepizole: 15 mg/kg load, 10 mg/kg q12h × 4, then 15 mg/kg q12h; every 4 h during haemodialysis.", "Enter weight, dose number and dialysis status.", ["Continue until level < 20 mg/dL and asymptomatic"], "Methanol or ethylene glycol poisoning.", "Add folate (methanol) or thiamine and pyridoxine (ethylene glycol).");
TOOL_INFO["gahs"] = i("GAHS (Glasgow Alcoholic Hepatitis Score): age, WBC, urea, INR and bilirubin, scored 1–3.", "Choose a range for each item.", ["< 9: lower risk", "≥ 9: high risk; steroids benefit if DF ≥ 32"], "Alcoholic hepatitis.", "Range 5–12.");
TOOL_INFO["gmaws"] = i("GMAWS: tremor, sweating, hallucinations, orientation and agitation, each 0–2.", "Choose each item at every assessment.", ["0: none", "1–3: diazepam 10 mg", "4–8: diazepam 20 mg", "9–10: senior review"], "Symptom-triggered alcohol withdrawal treatment.", "Escalate for persistent high scores or unstable vital signs.");
TOOL_INFO["hiet"] = i("HIET: regular insulin 1 unit/kg bolus then 1 unit/kg/h (up to about 10), with dextrose 0.5 g/kg/h and potassium replacement.", "Enter weight, glucose and potassium.", ["Glucose target 100–250 mg/dL", "K+ target 2.8–3.5"], "Calcium channel blocker or beta-blocker overdose with shock.", "Frequent glucose checks; dextrose may be needed for 24 h after.");
TOOL_INFO["naloxone-drip"] = i("Naloxone infusion = two-thirds of the effective bolus dose per hour.", "Enter the bolus that reversed respiratory depression and the infusion concentration.", ["Rebolus half the dose at about 15 min"], "Long-acting opioid overdose.", "Titrate to breathing, not consciousness; avoid precipitating withdrawal.");
TOOL_INFO["ort-oud"] = i("ORT-OUD (Revised Opioid Risk Tool): 9 yes/no items, 1 point each.", "Tick each item that applies.", ["0–2 low", "≥ 3 high"], "Opioid use disorder risk in chronic pain.", "Drops the sex weighting of the original ORT.");
// Neurology
for (const id of ["steroid-conversion", "gcs", "pecarn-head", "sodium-correction-rate", "ich-score", "mrs", "nexus-head-ct", "berg-balance", "sjogren-acr-eular", "abbey-pain", "abc-2", "aspects", "ascod", "brain-met-velocity", "catch", "chalice", "chip-rule", "capd", "fast-ed", "func-score", "go-far", "hat-score", "ice-score", "icans", "infant-scalp-score", "iwg2-alzheimer", "katz-adl", "mcdonald-2017", "denver-bcvi", "ndi", "nincds-adrda", "painad", "uc-davis-head", "pgcs", "nexus-ii-peds", "pednihss", "phenytoin-correction", "mcdonald-2010", "sins", "stanford-sleepiness", "west-haven"]) TOOL_INFO[`neuro-${id}`] = TOOL_INFO[id];
TOOL_INFO["cha2ds2-vasc"] = i("CHA₂DS₂-VASc: CHF, hypertension, age (65–74 = 1, ≥ 75 = 2), diabetes, prior stroke/TIA (2), vascular disease and female sex (1).", "Choose age and sex, then tick each condition.", ["0 (men) / 1 (women): no anticoagulation", "1 (men) / 2 (women): consider anticoagulation", "≥ 2 (men) / ≥ 3 (women): anticoagulate"], "Non-valvular atrial fibrillation.", "Not for valvular AF or mechanical valves. Weigh with bleeding risk (HAS-BLED).");
TOOL_INFO["nihss"] = i("NIHSS: 15 items (consciousness, gaze, fields, face, limbs, ataxia, sensation, language, dysarthria, neglect); 0–42.", "Score what the patient does on first attempt, item by item.", ["0 none", "1–4 minor", "5–15 moderate", "16–20 moderate-severe", "21–42 severe"], "Acute stroke assessment and monitoring.", "Under-weights posterior circulation strokes. A rise of ≥ 4 means deterioration.");
TOOL_INFO["has-bled"] = i("HAS-BLED: 9 risk factors, 1 point each.", "Tick each factor present.", ["0–2 low-moderate", "≥ 3 high bleeding risk"], "AF patients on or starting anticoagulation.", "Use to fix modifiable risks, not to withhold anticoagulation.");
TOOL_INFO["cha2ds2-va"] = i("CHA₂DS₂-VA: CHA₂DS₂-VASc without the sex category (ESC 2024).", "Choose age, then tick each condition.", ["0 low", "1 consider anticoagulation", "≥ 2 anticoagulate"], "Atrial fibrillation stroke risk.", "Not for mechanical valves or moderate-severe mitral stenosis.");
TOOL_INFO["abcd2"] = i("ABCD²: age, BP, clinical features, duration and diabetes; 0–7.", "Tick or choose each item.", ["0–3 low", "4–5 moderate", "6–7 high"], "Suspected TIA.", "Do not use alone to decide discharge (ACEP).");
TOOL_INFO["canadian-ct-head"] = i("Canadian CT Head Rule: 5 high-risk and 2 medium-risk factors.", "Tick exclusions first, then risk factors.", ["Any high-risk factor: CT (neurosurgical risk)", "Any medium-risk: CT", "None: no CT"], "Minor head injury, GCS 13–15, age ≥ 16.", "Not for anticoagulated patients or those with seizures.");
TOOL_INFO["barthel"] = i("Barthel Index: 10 ADL items scored in 5-point steps; 0–100.", "Choose what the patient actually does.", ["0–20 total", "21–60 severe", "61–90 moderate", "91–99 slight dependence", "100 independent"], "Stroke and rehabilitation.", "Ceiling effect: 100 does not mean living alone is safe.");
TOOL_INFO["bfcrs"] = i("Bush-Francis: 23 items; the first 14 form the screen.", "Rate each item from examination.", ["Screen: ≥ 2 of items 1–14 positive = catatonia likely", "Total: severity (0–69)"], "Suspected catatonia.", "Exclude NMS and other medical causes; consider a lorazepam challenge.");
TOOL_INFO["urine-protein-estimate"] = i("Spot urine protein ÷ creatinine (both mg/dL) ≈ grams of protein per day.", "Enter both spot values.", ["< 0.15 normal", "0.15–0.5 low-grade", "0.5–3.5 significant", "> 3.5 nephrotic range"], "Estimating proteinuria without a 24-h collection.", "Less accurate with very high or low muscle mass.");
TOOL_INFO["rope"] = i("RoPE: absence of hypertension, diabetes, prior stroke/TIA and smoking, cortical infarct, and younger age; 0–10.", "Tick each item and choose age.", ["0–3: PFO likely incidental", "7–10: PFO likely causal"], "Cryptogenic stroke with PFO.", "Use with PASCAL to decide on closure.");
TOOL_INFO["chads2"] = i("CHADS₂: CHF, hypertension, age ≥ 75, diabetes (1 each), stroke/TIA (2).", "Tick each item.", ["0 low", "1 moderate", "≥ 2 high"], "AF stroke risk.", "Superseded by CHA₂DS₂-VASc / CHA₂DS₂-VA.");
TOOL_INFO["canadian-cspine"] = i("Canadian C-Spine Rule: high-risk factors, low-risk factors, then active neck rotation.", "Tick factors in order.", ["High-risk factor: image", "No low-risk factor: image", "Cannot rotate 45°: image", "Otherwise: no imaging"], "Alert (GCS 15), stable trauma patients ≥ 16 y.", "Not for penetrating trauma, paralysis or known spine disease.");
TOOL_INFO["canadian-syncope"] = i("Canadian Syncope Risk Score: 9 clinical, ECG and lab items; −3 to 11.", "Tick each item and choose the ED diagnosis.", ["≤ −2 very low", "−1 to 0 low", "1–3 medium", "4–5 high", "≥ 6 very high"], "Adults with syncope in the ED.", "Excludes patients with clear non-syncopal causes.");
TOOL_INFO["moca"] = i("MoCA: 7 cognitive domains, total 30, +1 for ≤ 12 years of education.", "Enter each domain score.", ["≥ 26 normal", "18–25 mild", "10–17 moderate", "< 10 severe"], "Screening for mild cognitive impairment.", "Requires official training; screening only.");
TOOL_INFO["nexus-cspine"] = i("NEXUS: no midline tenderness, deficit, altered consciousness, intoxication or distracting injury.", "Tick any criterion present.", ["Any present: image", "None: no imaging"], "Blunt trauma, suspected C-spine injury.", "Lower sensitivity in older adults.");
TOOL_INFO["four-score"] = i("FOUR: eye, motor, brainstem and respiration, each 0–4; total 0–16.", "Choose each component.", ["Lower = deeper coma", "0 = consider brain death evaluation"], "Coma, including intubated patients.", "No validated cut-offs; follow trends.");
TOOL_INFO["ischemic-stroke-collection"] = i("A list of the stroke tools in this module, grouped by stage of care.", "Search a tool name to open it.", ["Recognition", "Severity", "Treatment", "Prognosis", "Aetiology"], "Navigating stroke tools.", "Reference only.");
TOOL_INFO["2helps2b"] = i("2HELPS2B: 6 EEG and clinical features; B(I)RDs score 2.", "Tick each feature.", ["0: < 5% seizure risk", "1: 12%", "2: 27%", "≥ 3: ≥ 50%"], "Deciding cEEG duration.", "Validated in hospitalised adults on cEEG.");
TOOL_INFO["six-mwd"] = i("Enright equations: men 7.57×ht − 5.02×age − 1.76×wt − 309; women 2.11×ht − 2.29×wt − 5.78×age + 667.", "Choose sex, enter age, height, weight and optionally the distance walked.", ["Below LLN (predicted − 153 m men / − 139 m women) = reduced"], "Adults 40–80.", "Test protocol strongly affects results.");
TOOL_INFO["aims"] = i("AIMS: 7 body areas rated 0–4, plus 3 global items.", "Rate each area after the standard examination.", ["≥ 2 in two areas or ≥ 3 in one: probable TD"], "Patients on antipsychotics.", "Repeat regularly; global items are recorded, not totalled.");
TOOL_INFO["arc-hbr"] = i("ARC-HBR: 12 major and 6 minor criteria.", "Tick each criterion present.", ["≥ 1 major or ≥ 2 minor: high bleeding risk"], "Patients undergoing PCI.", "Consensus definition; guides DAPT duration.");
TOOL_INFO["brain-mets-guideline"] = i("Guideline summary on antiseizure prophylaxis and steroids for brain metastases.", "Read the recommendations.", ["No seizures: no prophylaxis", "Symptoms: dexamethasone, lowest effective dose"], "Adults with brain metastases.", "Reference only.");
TOOL_INFO["astral"] = i("ASTRAL: age/5 + NIHSS + delay > 3 h (2) + visual field defect (2) + abnormal glucose (1) + impaired consciousness (3).", "Enter age and NIHSS, tick the rest.", ["≥ 31: high chance of poor 90-day outcome"], "Acute ischaemic stroke prognosis.", "Not for treatment decisions.");
TOOL_INFO["atria-bleeding"] = i("ATRIA bleeding: anaemia 3, severe renal disease 3, age ≥ 75 2, prior bleed 1, hypertension 1.", "Tick each item.", ["0–3 low", "4 intermediate", "5–10 high"], "AF patients on warfarin.", "Derived on warfarin, not DOACs.");
TOOL_INFO["atria-stroke"] = i("ATRIA stroke: age points depend on prior stroke; plus female, diabetes, CHF, hypertension, proteinuria, eGFR < 45.", "Tick prior stroke, choose age, tick the rest.", ["0–5 low", "6 moderate", "7–15 high"], "AF stroke risk.", "Better calibrated than CHADS₂ in some cohorts.");
TOOL_INFO["awol"] = i("AWOL: age ≥ 80, cannot spell WORLD backward, not fully oriented, moderate or worse illness severity.", "Tick each item.", ["0–1 lower risk", "≥ 2 high delirium risk"], "Medical inpatients at admission.", "A screening tool, not diagnostic.");
TOOL_INFO["bjh-dysphagia"] = i("BJH-SDS: GCS, facial, tongue and palatal weakness, then a 3 oz water swallow.", "Tick any failed item.", ["Any fail: nil by mouth and SLP", "All pass: diet"], "Acute stroke before oral intake.", "Silent aspiration may be missed.");
TOOL_INFO["bps"] = i("BPS: facial expression, upper limbs, ventilator compliance, each 1–4; 3–12.", "Choose each behaviour.", ["3 none", "≥ 6 unacceptable pain"], "Intubated, sedated adults.", "Not for paralysed patients.");
TOOL_INFO["boston-syncope"] = i("Boston criteria: 8 groups of high-risk features.", "Tick any present.", ["Any: not low risk", "None: low risk"], "ED syncope.", "Single-centre derivation.");
TOOL_INFO["cts-6"] = i("CTS-6: 6 history and exam findings with weighted points; 0–26.", "Tick each finding.", ["≥ 12: CTS likely"], "Suspected carpal tunnel syndrome.", "Clinical tool; nerve conduction studies remain the reference.");
TOOL_INFO["cpp"] = i("CPP = MAP − ICP.", "Enter MAP (or SBP and DBP) and ICP.", ["< 60 ischaemia risk", "60–70 target in severe TBI"], "Patients with ICP monitoring.", "Zero the transducer at the tragus.");
TOOL_INFO["cp-sss"] = i("CP-SSS: gaze deviation (2), LOC questions/commands (1), arm weakness (1).", "Tick each finding.", ["≥ 2: LVO likely"], "Prehospital triage.", "Not a substitute for imaging.");
TOOL_INFO["cam-icu"] = i("CAM-ICU: acute or fluctuating course AND inattention AND (altered RASS or disorganised thinking).", "Choose RASS and tick features.", ["Positive: delirium", "RASS −4/−5: cannot assess"], "ICU patients.", "Screen every shift.");
TOOL_INFO["ivt-contraindications"] = i("Eligibility criteria plus absolute and relative contraindications to IV thrombolysis.", "Tick eligibility, then any contraindication.", ["Absolute: do not treat", "Relative: case-by-case", "None: eligible"], "Acute ischaemic stroke within 4.5 h.", "Checklist aid; follow local protocol.");
TOOL_INFO["acep-psych"] = i("ACEP 2017 clinical policy summary.", "Read the recommendations.", ["Medical clearance", "Suicide risk", "Agitation"], "Adult psychiatric patients in the ED.", "Reference only.");
TOOL_INFO["acep-asymptomatic-bp"] = i("ACEP 2013 clinical policy summary.", "Read the recommendations.", ["No routine tests", "No routine treatment", "Follow-up"], "Asymptomatic elevated BP in the ED.", "Reference only.");
TOOL_INFO["acep-headache"] = i("ACEP 2019 clinical policy summary.", "Read the recommendations.", ["Ottawa SAH Rule", "CT within 6 h", "LP or CTA"], "Acute headache in the ED.", "Reference only.");
TOOL_INFO["acep-tia"] = i("ACEP 2016 clinical policy summary.", "Read the recommendations.", ["Do not rely on ABCD² alone", "Imaging", "Rapid protocols"], "Suspected TIA in the ED.", "Reference only.");
TOOL_INFO["acep-mild-tbi"] = i("ACEP 2023 clinical policy summary.", "Read the recommendations.", ["Canadian CT Head Rule", "Anticoagulated patients", "Postconcussive syndrome"], "Mild TBI in the ED.", "Reference only.");
TOOL_INFO["acep-seizure"] = i("ACEP 2024 clinical policy summary.", "Read the recommendations.", ["First seizure", "Benzodiazepine-refractory", "Disposition"], "Adult seizures in the ED.", "Reference only.");
TOOL_INFO["ms-disease-steps"] = i("Disease Steps: 0–6 based on ambulation, plus U.", "Choose the step.", ["0–2 no aid", "3–4 cane", "5 bilateral support", "6 wheelchair"], "Multiple sclerosis.", "Ambulation only.");
TOOL_INFO["dapt-score"] = i("DAPT score: age (−2 to 0) plus 8 clinical and stent factors; −2 to 10.", "Choose age and tick each factor.", ["< 2: prolonged DAPT not recommended", "≥ 2: prolonged DAPT favourable"], "12 months after PCI without events.", "Not for patients with bleeding or ischaemic events in the first year.");
TOOL_INFO["delta-p"] = i("DELTA-P: bulbar weakness, erectile dysfunction, weight loss, tobacco, age ≥ 50, Karnofsky ≤ 60.", "Tick each item.", ["0–1 low", "≥ 3 high SCLC risk"], "Lambert-Eaton myasthenic syndrome.", "Use with SOX antibodies and imaging.");
TOOL_INFO["egsys"] = i("EGSYS: 6 weighted items; −2 to 12.", "Tick each item.", ["≥ 3: cardiac syncope likely"], "Syncope work-up.", "Derived in ED syncope cohorts.");
TOOL_INFO["esus"] = i("ESUS: non-lacunar infarct, no ≥ 50% stenosis, no cardioembolic source, no other cause.", "Tick each criterion met.", ["All four: ESUS"], "Cryptogenic stroke classification.", "Requires the minimum work-up.");
TOOL_INFO["face-drops"] = i("FACE DROPS: 7 weighted features.", "Tick each feature.", ["≤ 4 Bell palsy likely", "≥ 5 Lyme likely"], "Facial palsy in Lyme-endemic areas.", "Confirm with serology.");
TOOL_INFO["fisher-sah"] = i("Fisher grade 1–4 from blood pattern on initial CT.", "Choose the grade.", ["3: highest vasospasm risk"], "Aneurysmal SAH.", "Modified Fisher is preferred.");
TOOL_INFO["garfield-af"] = i("GARFIELD-AF Cox models for death, stroke/SE and major bleeding.", "Enter all inputs.", ["Risks at 6 months, 1 and 2 years"], "Newly diagnosed AF.", "Approximation of the published model.");
TOOL_INFO["gcs-pupils"] = i("GCS-P = GCS − pupil reactivity score (0–2); 1–15.", "Choose E, V, M and unreactive pupils.", ["Lower = higher mortality"], "TBI prognosis.", "Mortality is interpolated from the published curve.");
TOOL_INFO["gi-gpa"] = i("GI-GPA: KPS (0–2), age, extracranial metastases, number of brain metastases; 0–4.", "Choose each item.", ["0–1: 3 months", "3.5–4: 13 months median survival"], "GI cancer with brain metastases.", "Population estimates.");
TOOL_INFO["ham-d"] = i("HAM-D 17: items scored 0–4 or 0–2; 0–52.", "Rate each item from interview.", ["0–7 normal", "8–13 mild", "14–18 moderate", "19–22 severe", "≥ 23 very severe"], "Depression severity and response.", "Clinician-rated.");
TOOL_INFO["hints"] = i("HINTS: head impulse, nystagmus, test of skew.", "Choose each result.", ["Any worrying sign: central cause"], "Acute continuous vertigo with nystagmus.", "Requires training; not for episodic vertigo.");
TOOL_INFO["hunt-hess"] = i("Hunt & Hess grade 1–5 from clinical status.", "Choose the grade; tick serious systemic disease.", ["1–3 good grade", "4–5 poor grade"], "Aneurysmal SAH.", "Historical mortality figures.");
TOOL_INFO["impact-tbi"] = i("IMPACT core, extended and lab logistic models.", "Choose model and enter inputs.", ["6-month mortality", "Unfavourable outcome"], "Moderate-severe TBI (GCS ≤ 12).", "Population estimates; coefficients approximate the published models.");
TOOL_INFO["jones-arf"] = i("Revised Jones criteria (AHA 2015).", "Choose population risk and tick findings.", ["2 major, or 1 major + 2 minor, with GAS evidence"], "Suspected acute rheumatic fever.", "Criteria differ by population risk.");
TOOL_INFO["lams"] = i("LAMS: facial droop (0–1), arm drift (0–2), grip (0–2); 0–5.", "Choose each item.", ["≥ 4: LVO likely"], "Prehospital stroke triage.", "Not a substitute for imaging.");
TOOL_INFO["midas"] = i("MIDAS: days lost over 3 months across 5 questions.", "Enter days for each question.", ["0–5 I", "6–10 II", "11–20 III", "≥ 21 IV"], "Migraine disability.", "Recall bias.");
TOOL_INFO["mtoq-4"] = i("mTOQ-4: 4 items scored 0–2; 0–8.", "Choose each answer.", ["0 very poor", "1–5 poor", "6–7 moderate", "8 maximal"], "Acute migraine treatment efficacy.", "");
TOOL_INFO["mbig"] = i("mBIG: categories 1–3 from clinical and CT findings.", "Tick findings.", ["1: ED observation", "2: admit 24–48 h", "3: neurosurgery"], "TBI with intracranial injury.", "Follow local protocols.");
TOOL_INFO["mfis"] = i("MFIS: 21 items 0–4; physical, cognitive and psychosocial subscales; 0–84.", "Choose frequency over the past 4 weeks.", ["≥ 38 significant fatigue"], "Fatigue in MS.", "");
TOOL_INFO["modified-fisher"] = i("Modified Fisher grade 0–4 from SAH thickness and IVH.", "Choose SAH and tick IVH.", ["Higher = higher vasospasm risk"], "Aneurysmal SAH.", "");
TOOL_INFO["hoehn-yahr"] = i("Modified Hoehn and Yahr stages 0–5.", "Choose the stage.", ["≥ 3: postural instability"], "Parkinson's disease.", "Motor staging only.");
TOOL_INFO["mnihss"] = i("mNIHSS: 11 items of the NIHSS; 0–31.", "Score each item.", ["Higher = more severe"], "Stroke severity.", "");
TOOL_INFO["mrs-9q"] = i("mRS-9Q: 9 yes/no questions that assign an mRS grade.", "Tick each yes.", ["0–2 good outcome", "3–5 dependence"], "Structured mRS assessment.", "");
TOOL_INFO["msoar"] = i("Modified SOAR: stroke type, Oxfordshire class, age, pre-stroke mRS, NIHSS; 0–9.", "Choose each item.", ["Higher = higher early mortality"], "Acute stroke.", "Not for treatment decisions.");
TOOL_INFO["mg-adl"] = i("MG-ADL: 8 items 0–3; 0–24.", "Choose each item.", ["0–1 minimal symptoms", "≥ 2-point change meaningful"], "Myasthenia gravis.", "Patient-reported.");
TOOL_INFO["mgfa"] = i("MGFA classes I–V with subclasses a/b.", "Choose class and subclass.", ["V = intubation"], "Myasthenia gravis.", "Not for response to treatment.");
TOOL_INFO["neuropathic-pain-scale"] = i("NPS: 10 pain qualities rated 0–10.", "Enter each rating.", ["Higher = more severe"], "Neuropathic pain.", "No diagnostic cut-off.");
TOOL_INFO["new-orleans-head"] = i("New Orleans: 7 criteria.", "Tick any present.", ["Any: CT"], "Minor head injury with GCS 15.", "Low specificity.");
TOOL_INFO["oesil"] = i("OESIL: 4 items, 1 point each.", "Tick each item.", ["≥ 2: high 12-month mortality"], "Syncope.", "");
TOOL_INFO["ottawa-sah"] = i("Ottawa SAH Rule: 6 criteria.", "Tick any present.", ["Any: investigate", "None: ruled out"], "Alert patients with acute non-traumatic headache.", "Not for new deficits, prior aneurysm or recurrent headaches.");
TOOL_INFO["onls"] = i("ONLS: arm 0–5 + leg 0–7; 0–12.", "Choose each grade.", ["Higher = more limitation"], "Peripheral neuropathy.", "");
TOOL_INFO["pascal"] = i("PASCAL: RoPE score plus high-risk PFO features.", "Enter RoPE and tick high-risk features.", ["Unlikely", "Possible", "Probable"], "PFO closure decisions.", "");
TOOL_INFO["phases"] = i("PHASES: population, hypertension, age, size, earlier SAH, site.", "Choose or tick each item.", ["5-year rupture risk 0.4% to 17.8%"], "Unruptured intracranial aneurysm.", "");
TOOL_INFO["pre-score"] = i("PRE = age + 2 × NIHSS − 10 × ASPECTS.", "Enter age, NIHSS and ASPECTS.", ["≥ 50: unlikely to benefit"], "Anterior circulation LVO.", "Adjunct only.");
TOOL_INFO["plan-score"] = i("PLAN: preadmission comorbidities, level of consciousness, age, neurological deficits.", "Tick items and enter age.", ["Higher = higher mortality and dependency"], "Ischaemic stroke.", "Not for treatment decisions.");
TOOL_INFO["race-scale"] = i("RACE: face, arm, leg, gaze, aphasia or agnosia; 0–9.", "Choose each item and the side.", ["≥ 5: LVO likely"], "Prehospital stroke triage.", "");
TOOL_INFO["rcvs2"] = i("RCVS₂: thunderclap 5, carotid involvement −2, trigger 3, female 1, SAH 1.", "Tick each item.", ["≤ 2 unlikely", "≥ 5 RCVS likely"], "Intracranial vasoconstriction.", "");
TOOL_INFO["rosier"] = i("ROSIER: 5 stroke features (+1) and 2 mimic features (−1).", "Tick each item.", ["≥ 1 stroke likely"], "ED stroke recognition.", "Check glucose first.");
TOOL_INFO["alsfrs-r"] = i("ALSFRS-R: 12 items 0–4; 0–48.", "Choose each item.", ["Progression = (48 − score) / months"], "ALS.", "");
TOOL_INFO["rass"] = i("RASS: +4 to −5.", "Observe, then voice, then physical stimulus.", ["0 to −2: usual ICU target"], "ICU sedation.", "");
TOOL_INFO["rose-syncope"] = i("ROSE: BRACES criteria.", "Tick any present.", ["Any: high risk"], "ED syncope.", "");
TOOL_INFO["sf-syncope"] = i("San Francisco Syncope Rule: CHESS.", "Tick any present.", ["Any: not low risk"], "ED syncope.", "Lower sensitivity on external validation.");
TOOL_INFO["schwab-england"] = i("Schwab and England: 0–100% independence.", "Choose the level.", ["Higher = more independent"], "Parkinson's disease.", "");
TOOL_INFO["sich-score"] = i("sICH: NCCT category, age, sex, hypertension/coagulopathy; 0–6.", "Choose or tick each item.", ["≥ 3: consider catheter angiography"], "Non-traumatic ICH.", "");
TOOL_INFO["sedan"] = i("SEDAN: glucose, early infarct signs, hyperdense artery, age, NIHSS; 0–6.", "Choose or tick each item.", ["Higher = higher sICH risk"], "Before IV thrombolysis.", "Not for withholding treatment.");
TOOL_INFO["setscore"] = i("SETscore: neurological, organ function and procedural items; 0–48.", "Tick each item.", ["> 10: tracheostomy likely"], "Ventilated neurocritical care patients.", "");
TOOL_INFO["mfis-5"] = i("Shortened MFIS: 5 items 0–4; 0–20.", "Choose each answer.", ["Higher = more fatigue impact"], "Fatigue in MS.", "");
TOOL_INFO["sms-motor"] = i("SMS: obeys 2, localises 1, withdraws or worse 0.", "Choose the best motor response.", ["< 2: high risk"], "Head trauma.", "");
TOOL_INFO["slics"] = i("SLICS: morphology, discoligamentous complex, neurological status; 0–10.", "Choose each item.", ["< 4 non-operative", "≥ 5 operative"], "Subaxial cervical injury.", "");
TOOL_INFO["sudbury-vertigo"] = i("Sudbury: 7 weighted factors; −5 to 17.", "Tick each item.", ["< 5 low", "5–8 moderate", "> 8 high"], "ED vertigo.", "");
TOOL_INFO["tnk-dosing"] = i("Tenecteplase 0.25 mg/kg, max 25 mg, single bolus.", "Enter weight.", ["Dose in mg and mL"], "Acute ischaemic stroke.", "Check contraindications.");
TOOL_INFO["tdn-grade"] = i("TDN: therapy (T0–T4), disability (D0–D3), new neuro deficit (N).", "Choose therapy and tick disability items.", ["Higher = more severe adverse event"], "Complication grading.", "");
TOOL_INFO["tlics"] = i("TLICS: morphology, neurology, PLC; 0–10.", "Choose each item.", ["≤ 3 non-operative", "≥ 5 operative"], "Thoracolumbar injury.", "");
TOOL_INFO["thrive"] = i("THRIVE: age, NIHSS and chronic diseases; 0–9. THRIVE-c adds LVO, ASPECTS and EVT.", "Enter inputs.", ["0–2 good", "3–5 intermediate", "6–9 poor prognosis"], "Ischaemic stroke.", "Prognosis only.");
TOOL_INFO["tpa-dosing"] = i("Alteplase 0.9 mg/kg, max 90 mg; 10% bolus, 90% over 60 min.", "Enter weight.", ["Bolus and infusion doses"], "Acute ischaemic stroke.", "Check contraindications.");
TOOL_INFO["triss"] = i("TRISS: logistic model from RTS, ISS and age by blunt or penetrating trauma.", "Enter inputs.", ["Probability of survival"], "Trauma quality assurance.", "");
TOOL_INFO["trunk-impairment"] = i("TIS: static (7), dynamic (10), coordination (6); 0–23.", "Score each item.", ["Higher = better trunk control"], "Stroke rehabilitation.", "");
TOOL_INFO["webster-pd"] = i("Webster: 10 items 0–3; 0–30.", "Choose each item.", ["1–10 early", "11–20 moderate", "21–30 severe"], "Parkinson's disease.", "");

// Anesthesiology
for (const [src, id] of [["map", "map"], ["dasi", "dasi"], ["charlson", "charlson"], ["cage", "cage"], ["rdos", "rdos"], ["abbey-pain", "abbey-pain"], ["bops", "bops"], ["bps", "bps"], ["cheops", "cheops"], ["c-diva", "c-diva"], ["heaven", "heaven"], ["neuropathic-pain-scale", "neuropathic-pain-scale"], ["nvps", "nvps"], ["ort-oud", "ort-oud"], ["sms-motor", "sms-motor"], ["stanford-sleepiness", "stanford-sleepiness"], ["flacc", "flacc"], ["tonsillectomy-guideline", "tonsillectomy-guideline"]]) TOOL_INFO[`anes-${id}`] = TOOL_INFO[src];
TOOL_INFO["rcri"] = i("RCRI: 6 risk factors, 1 point each.", "Tick each factor present.", ["0: 0.5%", "1: 1.1%", "2: 5%", "≥ 3: 10% major cardiac events"], "Adults before noncardiac surgery.", "Underestimates risk in vascular surgery.");
TOOL_INFO["stop-bang"] = i("STOP-BANG: 8 yes/no items.", "Tick each item.", ["0–2 low", "3–4 intermediate", "5–8 high"], "Pre-operative OSA screening.", "Not well validated in pregnancy.");
TOOL_INFO["ariscat"] = i("ARISCAT: 7 weighted risk factors; 0–123.", "Choose or tick each item.", ["< 26 low", "26–44 intermediate", "≥ 45 high"], "Postoperative pulmonary complication risk.", "");
TOOL_INFO["ciwa-ar"] = i("CIWA-Ar: 10 items (9 scored 0–7, orientation 0–4); 0–67.", "Rate each item at the bedside.", ["≤ 8 minimal", "9–19 mild-moderate", "≥ 20 severe"], "Alcohol withdrawal.", "Needs a communicative patient.");
TOOL_INFO["opiate-conversion"] = i("Converted dose = dose × (equivalent of new drug ÷ equivalent of current drug), using mg equal to 10 mg parenteral morphine.", "Choose both drugs and enter the total daily dose.", ["Reduce 25–50% for cross-tolerance"], "Opioid rotation.", "Not for methadone or transdermal fentanyl.");
TOOL_INFO["sofa-2"] = i("SOFA-2: 6 organ systems, 0–4 each; 0–24.", "Choose the worst value in 24 h per system.", ["Higher = more organ dysfunction"], "Adult ICU patients.", "Not an individual mortality calculator.");
TOOL_INFO["local-anesthetic-dose"] = i("Max dose = mg/kg × weight; volume = dose ÷ (concentration % × 10).", "Choose drug and concentration, enter weight, tick epinephrine.", ["Bupivacaine 2, lidocaine 5 (7 with epi), mepivacaine 5 (7), prilocaine 6, ropivacaine 3 mg/kg"], "Infiltration and regional blocks.", "Subtract doses already given.");
TOOL_INFO["gupta-resp-failure"] = i("Logistic model: −1.7397 + functional status, ASA, sepsis, emergency and procedure coefficients.", "Choose each item.", ["Predicted risk %"], "Pre-operative risk assessment.", "");
TOOL_INFO["asa-ps"] = i("ASA classes I–VI with E for emergency.", "Choose class; tick emergency.", ["III–IV: higher risk"], "Pre-operative assessment.", "Not a risk score by itself.");
TOOL_INFO["allowable-blood-loss"] = i("ABL = EBV × (Hb initial − Hb final) ÷ mean Hb.", "Choose patient group, enter weight and Hb values.", ["mL before transfusion threshold"], "Intra-operative planning.", "Assumes isovolaemic replacement.");
TOOL_INFO["gupta-pneumonia"] = i("Logistic model: −2.8977 + 0.0144 × age + coefficients.", "Enter age and choose each item.", ["Predicted risk %"], "Pre-operative risk assessment.", "");
TOOL_INFO["sf-ratio"] = i("S/F = SpO₂ ÷ FiO₂ (fraction).", "Enter SpO₂ and FiO₂.", ["≤ 315 ≈ P/F 300", "≤ 235 ≈ P/F 200"], "Non-invasive oxygenation assessment.", "Unreliable when SpO₂ > 97%.");
TOOL_INFO["apfel"] = i("Apfel: 4 risk factors, 1 point each.", "Tick each factor.", ["0: 10%", "1: 21%", "2: 39%", "3: 61%", "4: 79%"], "PONV risk in adults.", "");
TOOL_INFO["possum"] = i("POSSUM: 12 physiological and 6 operative items (1/2/4/8); logistic equations.", "Choose each item.", ["Morbidity %", "POSSUM and P-POSSUM mortality %"], "General surgery.", "POSSUM over-predicts mortality.");
TOOL_INFO["drip"] = i("DRIP: 4 major (2 points) and 6 minor (1 point) risk factors.", "Tick each factor.", ["< 4 low", "≥ 4 high"], "Bacterial pneumonia.", "");
TOOL_INFO["fat-free-mass"] = i("Janmahasatian: men 9270 × wt ÷ (6680 + 216 × BMI); women 9270 × wt ÷ (8780 + 244 × BMI).", "Choose sex, enter weight and height.", ["Fat-free mass in kg"], "Drug dosing in obesity.", "");
TOOL_INFO["intraop-fluids"] = i("Maintenance = weight + 40 mL/h; NPO deficit replaced ½, ¼, ¼ over 3 h, plus surgical trauma loss.", "Enter weight and NPO hours, choose trauma.", ["mL for hours 1, 2, 3 and per hour after"], "Adults > 20 kg.", "Liberal approach; replace blood loss separately.");
TOOL_INFO["nhfs"] = i("NHFS: 7 items; 30-day mortality = 100 ÷ (1 + e^(5.012 − 0.481 × NHFS)).", "Choose age and tick each item.", ["0: 0.7%", "4: 4.4%", "6: 10.7%", "8: 23.8%"], "Hip fracture surgery.", "");
TOOL_INFO["baws"] = i("BAWS: 5 items, 0–3 each; 0–15.", "Choose each item.", ["< 3 PRN", "3–5 10 mg", "6–8 20 mg", "> 8 notify"], "Alcohol withdrawal with oral diazepam.", "");
TOOL_INFO["comm"] = i("COMM: 17 items, 0–4 each; 0–68.", "Choose frequency over the past 30 days.", ["≥ 9 positive"], "Patients on long-term opioids.", "");
TOOL_INFO["egri"] = i("EGRI: 7 airway items; 0–12.", "Choose each item.", ["≥ 4 difficult intubation likely"], "Pre-operative airway assessment.", "");
TOOL_INFO["mallampati"] = i("Modified Mallampati classes I–IV.", "Choose the view.", ["I–II lower risk", "III–IV higher risk"], "Airway assessment.", "Poor accuracy alone.");
TOOL_INFO["procedural-sedation-guideline"] = i("ACEP 2014 clinical policy summary.", "Read the recommendations.", ["Fasting", "Capnography", "Personnel", "Medications"], "ED procedural sedation.", "Reference only.");
TOOL_INFO["surgical-apgar"] = i("SAS: blood loss, lowest MAP and lowest HR; 0–10.", "Choose each item.", ["0–4 very high", "5–6 elevated", "7–8 intermediate", "9–10 low"], "End of surgery.", "");
TOOL_INFO["vexus"] = i("VExUS: IVC ≥ 2 cm, then the number of severe hepatic, portal and intrarenal patterns.", "Choose each finding.", ["0 none", "1 mild", "2 moderate", "3 severe"], "Venous congestion assessment.", "");

// Neurosurgery
for (const id of ["neuro-gcs", "neuro-ich-score", "neuro-nexus-head-ct", "neuro-berg-balance", "gcs-pupils", "phases", "neuro-aspects", "ottawa-sah", "alsfrs-r", "mbig", "hunt-hess", "modified-fisher", "tnk-dosing", "mrs-9q", "tlics", "neuro-denver-bcvi", "neuro-fast-ed", "neuro-catch", "neuro-func-score", "triss", "hints", "rcvs2", "fisher-sah", "impact-tbi", "neuro-ascod", "neuro-brain-met-velocity", "cpp", "neuro-chalice", "neuro-chip-rule", "acep-mild-tbi", "esus", "gi-gpa", "neuro-hat-score", "neuro-infant-scalp-score", "mfis", "neuro-uc-davis-head", "setscore", "mfis-5", "slics", "tdn-grade"]) TOOL_INFO[`nsurg-${id.replace(/^neuro-/, "")}`] = TOOL_INFO[id];
TOOL_INFO["aub-has2"] = i("AUB-HAS2: heart disease, symptoms, age ≥ 75, Hb < 12, vascular and emergency surgery; 1 point each.", "Tick each item.", ["0–1 low", "2–3 intermediate", "≥ 4 high (17.5%)"], "Adults before noncardiac surgery.", "Should not delay urgent surgery.");
TOOL_INFO["breast-ca-brain-mets"] = i("Graesslin nomogram: age, grade, receptor status, time to first metastasis and non-brain sites; 0–293 points.", "Choose each item.", ["0–79: < 4%", "263–293: 47%"], "Stage IV breast cancer at first metastasis.", "Bands are read visually from the nomogram.");
TOOL_INFO["nsurg-periop-anticoagulation"] = i("PAUSE / ACCP 2022 interruption plan, with intracranial and spinal surgery as high bleeding risk.", "Choose drug and bleeding risk; add CrCl or thrombotic risk when asked.", ["Last dose", "Bridging yes/no", "Restart timing"], "Patients on anticoagulants before surgery.", "Restart after intracranial surgery is a surgeon decision.");
TOOL_INFO["pons"] = i("PONS: low BMI (< 18.5, or < 20 if > 65), weight loss > 10%, intake < 50%, or albumin < 3.0 g/dL.", "Enter weight, height and albumin; tick the rest.", ["Any positive: high nutrition risk"], "Adults before major surgery.", "Screening only.");
TOOL_INFO["gbm-radiation"] = i("ASTRO 2016 glioblastoma radiotherapy recommendations as decision support.", "Choose setting and MGMT, enter age and KPS.", ["< 70 and KPS ≥ 60: 60 Gy + TMZ", "≥ 70 and KPS ≥ 50: hypofractionated", "Poor PS: options"], "Glioblastoma after biopsy or resection.", "Decision support only.");
for (const [src, id] of [["rcri", "rcri"], ["ottawa-ankle", "ottawa-ankle"], ["geneva-revised", "geneva-revised"], ["berg-balance", "berg-balance"], ["sins", "sins"], ["kocher", "kocher"], ["cts-6", "cts-6"], ["pmr-acr-eular", "pmr-acr-eular"], ["katz-adl", "katz-adl"], ["denver-bcvi", "denver-bcvi"], ["ndi", "ndi"], ["nhfs", "nhfs"], ["periop-anticoagulation", "periop-anticoagulation"], ["pons", "pons"], ["rapid-hip", "rapid-hip"], ["rip-patella", "rip-patella"], ["slics", "slics"], ["tlics", "tlics"], ["wisconsin-facial-ct", "wisconsin-facial-ct"]]) TOOL_INFO[`ortho-${id}`] = TOOL_INFO[src];
TOOL_INFO["wells-dvt"] = i("Wells DVT: nine clinical items score +1 each; an alternative diagnosis at least as likely scores −2.", "Tick each item that applies.", ["≤ 0 low (5%)", "1–2 moderate (17%)", "≥ 3 high", "Two-tier: ≤ 1 unlikely, ≥ 2 likely"], "Outpatients with suspected lower-limb DVT.", "Less reliable in inpatients and pregnancy; combine with D-dimer or ultrasound.");
TOOL_INFO["lrinec"] = i("LRINEC: CRP, WBC, haemoglobin, sodium, creatinine and glucose give 0–13 points.", "Choose each lab range.", ["≤ 5 low (< 50%)", "6–7 intermediate", "≥ 8 high (> 75%)"], "Severe soft tissue infection where necrotizing fasciitis is possible.", "Low sensitivity: a low score never rules it out. Clinical suspicion means surgical exploration.");
TOOL_INFO["das28-crp"] = i("DAS28-CRP = 0.56√TJC28 + 0.28√SJC28 + 0.36 ln(CRP mg/L + 1) + 0.014 × GH + 0.96.", "Enter joint counts, CRP and patient global health (0–100).", ["< 2.6 remission", "2.6–3.2 low", "3.2–5.1 moderate", "> 5.1 high"], "Monitoring rheumatoid arthritis.", "Lower than DAS28-ESR for the same patient; the 28-joint count misses feet and ankles.");
TOOL_INFO["das28-esr"] = i("DAS28-ESR = 0.56√TJC28 + 0.28√SJC28 + 0.70 ln(ESR) + 0.014 × GH.", "Enter joint counts, ESR and patient global health (0–100).", ["< 2.6 remission", "2.6–3.2 low", "3.2–5.1 moderate", "> 5.1 high"], "Monitoring rheumatoid arthritis.", "ESR rises with age, anaemia and sex; feet and ankles are not counted.");
TOOL_INFO["fracture-index"] = i("FRACTURE Index: age, prior fracture, maternal hip fracture, weight ≤ 125 lb, smoking, using arms to stand, and optional hip T-score.", "Choose age and T-score (or Not measured); tick the rest.", ["Without BMD: ≥ 4 high", "With BMD: ≥ 6 high"], "Postmenopausal women aged 65 and over.", "Developed in women from the SOF cohort.");
TOOL_INFO["acr-eular-ra"] = i("2010 ACR/EULAR: joints (0–5), serology (0–3), acute-phase reactants (0–1) and duration (0–1).", "Choose each domain.", ["≥ 6/10: definite RA"], "Synovitis in ≥ 1 joint not better explained by another disease.", "Classification criteria, not diagnostic; erosive RA qualifies regardless.");
TOOL_INFO["cdai-ra"] = i("CDAI = TJC28 + SJC28 + patient global (0–10) + provider global (0–10).", "Enter joint counts and both global scores.", ["≤ 2.8 remission", "2.9–10 low", "10.1–22 moderate", "> 22 high"], "RA monitoring when labs are not available.", "Global scores are subjective.");
TOOL_INFO["age-adjusted-esr-crp"] = i("Upper limit of normal: ESR = age/2 (men) or (age + 10)/2 (women); CRP mg/dL = age/50 (men) or age/50 + 0.6 (women).", "Choose sex and enter age; optionally enter measured values to compare.", ["Above the limit: raised for age and sex"], "Interpreting inflammatory markers in older adults.", "Non-specific; check the lab's CRP units.");
TOOL_INFO["asdas-crp"] = i("ASDAS-CRP = 0.12 back pain + 0.06 stiffness + 0.11 patient global + 0.07 peripheral + 0.58 ln(CRP + 1); CRP < 2 mg/L counts as 2.", "Enter four 0–10 scores and CRP in mg/L.", ["< 1.3 inactive", "1.3–2.1 low", "2.1–3.5 high", "> 3.5 very high"], "Axial spondyloarthritis.", "Preferred over ASDAS-ESR.");
TOOL_INFO["ottawa-knee"] = i("Ottawa Knee: age ≥ 55, isolated patellar or fibular head tenderness, cannot flex to 90°, cannot bear weight.", "Tick any that apply.", ["Any positive: X-ray", "None: no X-ray"], "Adults with acute knee injury.", "Not for children, injuries > 7 days old or altered consciousness.");
TOOL_INFO["pecarn-cspine"] = i("PECARN C-spine (2024): high-risk features suggest CT; other risk factors suggest plain X-ray.", "Choose GCS and AVPU; tick the findings.", ["High risk 12.1%: CT", "Risk factors 2.8%: X-ray", "None 0.2%: clinical clearance"], "Children under 18 with blunt trauma.", "Not validated in suspected abuse.");
TOOL_INFO["trip-cast"] = i("TRiP(cast): trauma type, immobilisation, patient factors and comorbidities.", "Choose each category; tick risk factors.", ["< 7 low", "≥ 7 high: consider prophylaxis"], "Adults with lower-limb cast or brace not admitted to hospital.", "Weigh against bleeding risk.");
TOOL_INFO["acr-eular-gout"] = i("2015 ACR/EULAR gout: entry criterion, MSU crystals as sufficient, otherwise clinical, lab and imaging points.", "Tick entry and MSU; choose each domain.", ["≥ 8: gout"], "Suspected gout.", "Urate measured off urate-lowering therapy and > 4 weeks from flare.");
TOOL_INFO["mirels"] = i("Mirels: site, size, nature and pain each score 1–3 (total 4–12).", "Choose each item.", ["≤ 7 observe", "8 consider fixation", "≥ 9 fix"], "Long-bone metastasis.", "Size judged on plain films; tends to over-predict.");
TOOL_INFO["mess"] = i("MESS: skeletal/soft-tissue injury, ischaemia (doubled if > 6 h), shock and age.", "Choose each item; tick ischaemia > 6 h.", ["< 7 salvage", "≥ 7 amputation likely"], "Severe lower-limb trauma.", "Later studies show poor sensitivity; never the sole basis for amputation.");
TOOL_INFO["caroc"] = i("CAROC: femoral neck T-score by age and sex, raised one category for fragility fracture or glucocorticoids, high risk if both.", "Choose sex, enter age and T-score, tick modifiers.", ["Low < 10%", "Moderate 10–20%", "High > 20%"], "Canadian adults aged 50+.", "Fracture of hip or spine alone is high risk; FRAX is an alternative.");
TOOL_INFO["acute-gout-rule"] = i("Janssens rule: male 2, prior attack 2, onset within 1 day 0.5, redness 1, 1st MTP 2.5, hypertension/CVD 1.5, uric acid > 5.88 mg/dL 3.5.", "Tick each item.", ["≤ 4 unlikely", "> 4 to < 8 indeterminate", "≥ 8 likely"], "Primary care monoarthritis.", "Septic arthritis can coexist.");
TOOL_INFO["sdai-ra"] = i("SDAI = TJC28 + SJC28 + CRP (mg/dL) + patient global + provider global.", "Enter counts, CRP in mg/dL and global scores.", ["≤ 3.3 remission", "3.4–11 low", "11.1–26 moderate", "> 26 high"], "RA monitoring.", "CRP must be in mg/dL.");
TOOL_INFO["asdas-esr"] = i("ASDAS-ESR = 0.08 back pain + 0.07 stiffness + 0.11 patient global + 0.09 peripheral + 0.29 √ESR.", "Enter four 0–10 scores and ESR.", ["< 1.3 inactive", "1.3–2.1 low", "2.1–3.5 high", "> 3.5 very high"], "Axial spondyloarthritis when CRP is unavailable.", "ASDAS-CRP is preferred.");
TOOL_INFO["caspar"] = i("CASPAR: inflammatory articular disease plus ≥ 3 points from psoriasis, nail dystrophy, RF negativity, dactylitis and new bone formation.", "Tick entry; choose psoriasis; tick the rest.", ["≥ 3 with entry: PsA"], "Suspected psoriatic arthritis.", "Classification criteria.");
TOOL_INFO["leiden-ua"] = i("Leiden rule: age × 0.02 plus points for sex, joint distribution, symmetry, stiffness, joint counts, CRP, RF and anti-CCP (0–14).", "Enter age; choose and tick each item.", ["≤ 6 low", "6–8 indeterminate", "≥ 8 high"], "Undifferentiated arthritis.", "Derived before the 2010 criteria.");
TOOL_INFO["osiris"] = i("OSIRIS = trunc(−0.2 × age) + trunc(0.2 × weight) + 2 if HRT − 2 if prior fracture.", "Enter age and weight; tick HRT and fracture.", ["> +1 low", "−3 to +1 intermediate", "< −3 high"], "Postmenopausal women.", "Screening tool, not a substitute for DXA.");
TOOL_INFO["orai"] = i("ORAI: age 0–15, weight 0–9, no current oestrogen 2.", "Choose each item.", ["≥ 9: densitometry"], "Women aged 45 and over.", "Screening tool only.");
TOOL_INFO["ost"] = i("OST = trunc(0.2 × (weight kg − age)).", "Choose sex, enter age and weight.", ["Women: > 1 low, −3 to 1 intermediate, < −3 high", "Men: > 3 low, −1 to 3 intermediate, < −1 high"], "Adults where DXA access is limited.", "Screening only.");
TOOL_INFO["pas-ra"] = i("PAS = (HAQ-DI × 3.33 + pain + patient global) / 3; HAQ-DI is the mean of the worst score in each of 8 categories, raised to 2 with aids or help.", "Answer the HAQ items; enter pain and global (0–10).", ["≤ 0.25 remission", "0.26–3.7 low", "3.71–< 8 moderate", "≥ 8 high"], "Patient-reported RA monitoring.", "Needs at least 6 categories answered.");
TOOL_INFO["pas2-ra"] = i("PAS II = (HAQ-II × 3.33 + pain + patient global) / 3; HAQ-II is the mean of 10 items.", "Answer all 10 items; enter pain and global.", ["≤ 0.25 remission", "0.26–3.7 low", "3.71–< 8 moderate", "≥ 8 high"], "Patient-reported RA monitoring.", "Shorter than PAS.");
TOOL_INFO["pittsburgh-knee"] = i("Pittsburgh: blunt trauma or fall plus age < 12, age > 50 or cannot bear weight.", "Tick the mechanism and findings.", ["Positive: X-ray"], "Acute knee injury including children.", "Not for injuries > 6 days old or prior knee surgery.");
TOOL_INFO["rhmp-30"] = i("RHMP-30 logistic model: age, sex, albumin, dementia, Katz ADL, ASA 4 and nursing home residence.", "Enter values; tick conditions.", ["< 5% low", "5–20% moderate", "> 20% high"], "Older adults with hip fracture.", "Developed in Dutch cohorts; supports shared decisions.");
TOOL_INFO["axspa-treatment"] = i("ACR/SAA/SPARTAN recommendations for ankylosing spondylitis and nr-axSpA.", "Read the summary.", ["NSAIDs → TNFi → IL-17i"], "Axial spondyloarthritis.", "Decision support only.");
TOOL_INFO["psa-treatment"] = i("2018 ACR/NPF psoriatic arthritis guideline.", "Read the summary.", ["TNFi first line in active disease"], "Psoriatic arthritis.", "Decision support only.");
TOOL_INFO["ra-treatment"] = i("ACR 2015/2021 rheumatoid arthritis guideline.", "Read the summary.", ["Methotrexate first", "Add biologic or JAKi"], "Rheumatoid arthritis.", "Decision support only.");
for (const id of ["ariscat", "opiate-conversion", "gupta-resp-failure", "asa-ps", "aub-has2", "gupta-pneumonia", "sf-ratio", "apfel", "possum", "lent", "pons", "flacc"]) TOOL_INFO[`cts-${id}`] = TOOL_INFO[id];
TOOL_INFO["cts-periop-anticoagulation"] = TOOL_INFO["nsurg-periop-anticoagulation"];
TOOL_INFO["caprini"] = i("Caprini 2005: age, surgery type, mobility and weighted risk factors summed.", "Choose age, surgery and mobility; tick each factor.", ["0 very low", "1–2 low", "3–4 moderate", "≥ 5 high"], "Surgical patients before VTE prophylaxis decisions.", "Weigh against bleeding risk.");
TOOL_INFO["gupta-mica"] = i("NSQIP logistic model: −5.25 + 0.02 × age + functional status + ASA + creatinine > 1.5 + procedure type.", "Enter age; choose each item.", ["< 1% low", "≥ 1% elevated"], "Adults before noncardiac surgery.", "Derived in US NSQIP data.");
TOOL_INFO["fick-cardiac-output"] = i("CO = VO₂ / (13.4 × Hb × (SaO₂ − SvO₂)/100); CI = CO / BSA (Mosteller).", "Enter Hb, saturations, height and weight; VO₂ if measured.", ["CO 4–8 L/min", "CI 2.5–4.0 L/min/m²", "CI < 2.2 shock range"], "Patients with a PA catheter.", "Estimated VO₂ can be off by ±25%.");
TOOL_INFO["h2fpef"] = i("H2FPEF points: BMI > 30 (2), ≥ 2 antihypertensives, AF (3), PASP > 35, age > 60, E/e′ > 9; plus continuous-model probability.", "Enter echo and clinical values.", ["0–1 low", "2–5 intermediate", "6–9 high"], "Unexplained dyspnoea with normal LVEF.", "Needs a good-quality echo.");
TOOL_INFO["isth-dic"] = i("ISTH overt DIC: platelets, fibrin marker, PT prolongation and fibrinogen (0–8).", "Confirm an underlying cause, then choose each lab.", ["≥ 5 overt DIC", "< 5 repeat in 1–2 days"], "Sepsis, trauma, cancer or obstetric complications.", "D-dimer cut-offs are local.");
TOOL_INFO["euroscore-ii"] = i("EuroSCORE II logistic model (Nashef 2012) of 18 patient, cardiac and operative factors.", "Enter age; tick and choose each factor.", ["Predicted in-hospital mortality %"], "Adults before major cardiac surgery.", "Use alongside the STS score.");
TOOL_INFO["add-rs"] = i("ADD-RS: one point per category (high-risk conditions, pain features, exam features).", "Tick each category with any feature.", ["0 low", "1 intermediate", "2–3 high"], "Suspected acute aortic dissection.", "ADD-RS alone should not exclude dissection; pair ≤ 1 with D-dimer.");
TOOL_INFO["stumbl"] = i("STUMBL = age/10 + 3 × rib fractures + lung disease 5 + anticoagulant 4 + SpO₂ points.", "Enter age and fracture count; tick and choose.", ["0–10: 13%", "11–15: 29%", "16–20: 52%", "≥ 31: 88%"], "Blunt chest wall trauma.", "UK derivation; local pathways vary.");
TOOL_INFO["duke-iscvid"] = i("2023 Duke-ISCVID: pathologic, major (microbiologic, imaging, surgical) and 7 minor criteria.", "Tick the criteria present.", ["Definite: 2 major, 1 major + 3 minor, or 5 minor", "Possible: 1 major + 1 minor or 3 minor"], "Suspected infective endocarditis.", "Organism lists differ with prosthetic material.");
TOOL_INFO["hestia"] = i("Hestia: 11 yes/no criteria.", "Tick any that apply.", ["0: outpatient treatment", "≥ 1: admit"], "Confirmed acute PE.", "Clinician judgement items are subjective.");
TOOL_INFO["tisdale-qt"] = i("Tisdale: age, sex, loop diuretic, K⁺, QTc, MI, QT drugs, sepsis and heart failure (0–21).", "Tick factors; choose QT drug count.", ["≤ 6 low", "7–10 moderate", "≥ 11 high"], "Cardiac care unit admissions.", "Derived in CCU patients.");
TOOL_INFO["papi"] = i("PAPi = (PASP − PADP) / RAP.", "Enter PA catheter pressures.", ["< 0.9 inferior MI risk", "< 1.0 RV dysfunction", "< 1.85 RV failure after LVAD"], "Right-heart catheterisation.", "Interpret with RAP/PCWP and echo.");
TOOL_INFO["bova"] = i("Bova: SBP 90–100 (2), raised troponin (2), RV dysfunction (2), HR ≥ 110 (1).", "Tick each finding.", ["0–2 stage I", "3–4 stage II", "> 4 stage III"], "Normotensive acute PE.", "Not for haemodynamically unstable PE.");
TOOL_INFO["ribscore"] = i("RibScore: 6 CT findings, 1 point each.", "Tick each finding.", ["≤ 1 low", "≥ 2 inpatient", "≥ 4 high"], "Rib fractures on CT.", "Radiographic only.");
TOOL_INFO["resp-ecmo"] = i("RESP: age, immune status, ventilation time, diagnosis and pre-ECMO factors (−22 to +15).", "Choose and tick each item.", ["≥ 6 class I 92%", "≤ −6 class V 18%"], "Severe respiratory failure on ECMO.", "Supports, not replaces, ECMO selection.");
TOOL_INFO["thakar-arf"] = i("Thakar: 10 preoperative factors (0–17).", "Tick and choose each factor.", ["0–2: 0.4%", "3–5: 1.8%", "6–8: 7.8%", "9–13: 21.5%"], "Adults before cardiac surgery.", "Predicts dialysis, not milder AKI.");
TOOL_INFO["euromacs-rhf"] = i("EUROMACS-RHF: RA/PCWP > 0.54, Hb ≤ 10, ≥ 2 inotropes, INTERMACS 1–3, severe RV dysfunction (0–9.5).", "Tick each finding.", ["0–2 low", "2.5–4 intermediate", "> 4 high"], "Before LVAD implantation.", "European registry derivation.");
TOOL_INFO["itas2010"] = i("ITAS2010: weighted systemic, abdominal, renal, neurological and cardiovascular items.", "Tick features new or worse in 3 months due to active disease.", ["< 2 inactive", "≥ 2 active"], "Takayasu arteritis follow-up.", "ITAS-A acute-phase points are not included here.");
TOOL_INFO["murray-lung"] = i("Murray: mean of CXR, PaO₂/FiO₂, PEEP and compliance points (0–4).", "Choose each component; mark unmeasured ones.", ["0 none", "0.1–2.5 mild–moderate", "> 2.5 severe", "≥ 3 ECMO referral"], "Acute lung injury and ARDS.", "All 4 components when ventilated.");
TOOL_INFO["rapid-pleural"] = i("RAPID: renal (urea), age, purulence, infection source, dietary (albumin) (0–7).", "Choose each item.", ["0–2 low", "3–4 medium", "5–7 high"], "Pleural infection.", "Derived from MIST trials.");
TOOL_INFO["readmits"] = i("READMITS: creatinine, BNP, age per decade, diabetes, female, no timely PCI and low SBP.", "Enter age; tick factors.", ["≤ 13 extremely low", "≥ 20 extremely high"], "Acute MI admissions.", "US cohort derivation.");
TOOL_INFO["save-ecmo"] = i("SAVE: diagnosis, age, weight, organ failure and pre-ECMO haemodynamics, minus 6 (−35 to +17).", "Choose and tick each item.", ["> 5 class I 75%", "≤ −10 class V 18%"], "VA-ECMO for refractory cardiogenic shock.", "ELSO registry derivation.");
TOOL_INFO["scarf"] = i("SCARF: incentive spirometry < 50%, RR > 20, pain ≥ 5, inadequate cough (0–4).", "Tick each finding daily.", ["0 low", "1–2 intermediate", "3–4 high"], "Rib fractures.", "Single-centre, not externally validated.");
for (const id of ["cockcroft-gault", "bmi-bsa", "radiation-bed", "ecog-ps", "karnofsky", "renal-nephrometry", "sins", "rmi-ovarian", "carg-tt", "mirels", "esas-r", "crash", "prostate-cancer-roach", "lansky", "malt-ipi", "brain-met-velocity", "figo-ovarian", "fuhrman-grade", "small-renal-masses", "aua-localized-prostate", "aua-mibc", "eau-mibc-metastatic", "sgo-neoadjuvant-ovarian", "breast-ca-brain-mets", "astro-endometrial", "gbm-radiation"]) TOOL_INFO[`ro-${id}`] = TOOL_INFO[id];
for (const [id, drug] of [["hfa-icos-her2", "HER2-targeted therapy"], ["hfa-icos-anthracycline", "anthracycline chemotherapy"], ["hfa-icos-vegf", "VEGF inhibitors"], ["hfa-icos-raf-mek", "RAF + MEK inhibitors"], ["hfa-icos-cml", "BCR-ABL TKIs for CML"], ["hfa-icos-myeloma", "proteasome inhibitors / IMiDs"]]) TOOL_INFO[id] = i(`HFA-ICOS baseline risk before ${drug}: each factor is very high, high or medium (1–2 points).`, "Tick each factor; choose graded items.", ["Any very high → very high", "Any high or medium ≥ 5 → high", "Medium 2–4 → medium", "0–1 → low"], `Patients about to start ${drug}.`, "Expert-consensus proforma; not externally validated as a score.");
TOOL_INFO["khorana"] = i("Khorana: cancer site (0–2), platelets ≥ 350, Hb < 10 or ESA, WBC > 11, BMI ≥ 35.", "Choose site; tick each lab item.", ["0 low", "1–2 intermediate", "≥ 3 high", "≥ 2: offer prophylaxis"], "Ambulatory patients starting chemotherapy.", "Weigh bleeding risk.");
TOOL_INFO["g8-geriatric"] = i("G8: 7 MNA items plus age (0–17).", "Choose each item.", ["≤ 14 abnormal: CGA", "> 14 normal"], "Older adults with cancer.", "Screening only; specificity about 65%.");
TOOL_INFO["mm-diagnostic"] = i("IMWG 2014: clonal plasma cells ≥ 10% or plasmacytoma, plus CRAB or SLiM myeloma-defining event.", "Tick criteria present.", ["Both → myeloma", "Clonal only → smoldering / MGUS"], "Suspected plasma cell disorder.", "CKD and other anaemia can mimic CRAB.");
TOOL_INFO["crs-grading"] = i("Lee 2014 CRS grade 1–5 with treatment.", "Choose the toxicity level; tick comorbidity for grade 2.", ["Grade 1–2 supportive", "Grade 2 with comorbidity, 3–4: tocilizumab ± steroids"], "After CAR-T or T-cell engaging therapy.", "ASTCT 2019 grading is now more common.");
TOOL_INFO["mm-response"] = i("IMWG 2006 response categories in order PD → sCR → CR → VGPR → PR → SD.", "Tick the criteria met.", ["sCR", "CR", "VGPR", "PR", "SD", "PD"], "Myeloma on treatment.", "Confirm on 2 assessments; MRD not included.");
TOOL_INFO["mgps"] = i("mGPS: CRP ≤ 10 → 0; CRP > 10 with albumin ≥ 3.5 → 1; with albumin < 3.5 → 2.", "Enter CRP (mg/L) and albumin (g/dL).", ["0 best", "2 worst"], "Patients with cancer.", "Absolute survival varies by tumour.");
TOOL_INFO["gps"] = i("GPS: 1 point each for CRP > 10 mg/L and albumin < 3.5 g/dL.", "Enter CRP and albumin.", ["0 best", "2 worst"], "Patients with cancer.", "mGPS is preferred in most studies.");
TOOL_INFO["prognostic-index-crp-wbc"] = i("PI: 1 point each for CRP > 10 mg/L and WBC > 11 × 10⁹/L.", "Enter CRP and WBC.", ["0 best", "2 worst"], "Patients with cancer.", "No fixed survival table.");
TOOL_INFO["colon-oxaliplatin-duration"] = i("ASCO 2019: T4 or N2 = high risk (6 months); T1–3 N1 = low risk (3 or 6 months).", "Choose T and N stage.", ["High risk: 6 months", "Low risk: 3 or 6 months"], "Resected stage III colon cancer.", "Shared decision-making always applies.");
TOOL_INFO["duval-cibmtr"] = i("Duval/CIBMTR: disease group, cytogenetics, HLA match, circulating blasts and performance status (0–6).", "Choose each item.", ["0: 42%", "1: 28%", "2: 15%", "≥ 3: 6% 3-year OS"], "AML transplanted with active disease.", "Myeloablative regimens only.");
for (const id of ["nsclc-adjuvant", "brain-mets-aed-steroids", "la-nsclc-rt", "acute-leukemia-workup", "neck-oral-oropharynx", "pancreatic-curable", "myeloma-bone-agents", "sbrt-early-nsclc", "myeloma-treatment", "sclc-treatment", "larynx-preservation"]) TOOL_INFO[id] = i("Guideline summary as shown on MDCalc.", "Read the summary.", ["Key recommendations listed"], "Clinicians applying the guideline.", "Decision support only; some recommendations predate newer agents.");
TOOL_INFO["pod-lrinec"] = TOOL_INFO["lrinec"];
TOOL_INFO["pedis"] = i("PEDIS: perfusion (0–2), extent (0–3), depth (0–3), infection (0–3) and sensation (0–1).", "Choose one option per category.", ["< 7 low risk", "≥ 7 high risk"], "Hospitalised patients with a diabetic foot ulcer.", "Not for secondary diabetes or ulcers from autoimmune disease or malignancy.");
for (const id of ["centor-mcisaac", "feverpain", "sjogren-acr-eular", "paradise", "neck-oral-oropharynx", "tonsillectomy-guideline", "larynx-preservation"]) TOOL_INFO[`ent-${id}`] = TOOL_INFO[id];
TOOL_INFO["opscc-rt"] = i("ASTRO 2017 recommendations on systemic therapy with definitive or postoperative RT in OPSCC.", "Read the summary.", ["IVA–IVB: high-dose cisplatin", "Margin+/ECE: PORT + cisplatin"], "Oropharyngeal SCC (AJCC 7th stages).", "Decision support only; predates de-escalation trials.");
for (const id of ["gupta-mica", "opiate-conversion", "gupta-resp-failure", "asa-ps", "gupta-pneumonia", "apfel", "flacc", "pons", "neck-oral-oropharynx", "opscc-rt"]) TOOL_INFO[`ps-${id}`] = TOOL_INFO[id];
TOOL_INFO["braden"] = i("Six-subscale nursing score for pressure-injury risk; lower is worse.", "Pick one option per subscale; the score is the sum (6–23).", ["19–23: no risk", "15–18: mild", "13–14: moderate", "10–12: high", "≤ 9: very high"], "Hospitalised and long-term care patients, on admission and regularly.", "Original at-risk cut-off ≤ 16; ≤ 18 often used in older adults.");
TOOL_INFO["rule-of-nines"] = i("Estimates % TBSA burned by adding body regions of about 9%.", "Choose the burned share of each region; the tool adds them.", ["< 10%: minor in adults", "≥ 20%: formal fluid resuscitation"], "Adults with partial- or full-thickness burns.", "Less accurate in children, obesity and very small or large burns; recheck with Lund and Browder.");
for (const id of ["map", "phoenix-sepsis", "apgar", "pecarn-febrile-infant", "step-by-step", "ett-size", "ins-outs", "rebound-bilirubin", "eat-sleep-console", "rochester", "heaven", "iut-volume"]) TOOL_INFO[`nicu-${id}`] = TOOL_INFO[id];
for (const id of ["centor-mcisaac", "gupta-mica", "feverpain", "opiate-conversion", "gupta-resp-failure", "asa-ps", "gupta-pneumonia", "apfel", "paradise", "periop-anticoagulation", "pons", "wisconsin-facial-ct", "neck-oral-oropharynx", "opscc-rt", "tonsillectomy-guideline"]) TOOL_INFO[`omfs-${id}`] = TOOL_INFO[id];
for (const id of ["steroid-conversion", "pen-fast", "pasi", "easi", "regiscar", "braden", "rule-of-nines", "uas", "scorten", "rema", "caspar", "maps", "sjogren-acr-eular", "sulf-fast", "pedis", "sm-who", "hfa-icos-raf-mek", "sm-icc", "scorma", "psa-treatment"]) TOOL_INFO[`derm-${id}`] = TOOL_INFO[id];
TOOL_INFO["isth-bat"] = i("Standardised bleeding history across 14 domains, each scored 0–4.", "Choose the patient group, then the worst episode in each domain.", ["Child ≥ 3 abnormal", "Adult male ≥ 4", "Adult female ≥ 6"], "Suspected inherited bleeding disorder (e.g. von Willebrand disease).", "A normal score does not exclude a disorder; cut-offs from Elbatarny 2014.");
TOOL_INFO["alt-70"] = i("Four-item score separating true lower-limb cellulitis from mimics.", "Tick the features present; points are summed (0–7).", ["0–2: unlikely", "3–4: indeterminate", "5–7: likely"], "Adult ED patients with a red leg.", "Not for abscess, penetrating trauma, burns, diabetic ulcer, hardware, post-op limbs or IV antibiotics in the last 48 h.");
TOOL_INFO["ipsm"] = i("Prognostic score for systemic mastocytosis, separate for non-advanced and advanced disease.", "Choose the disease type and enter the matching labs.", ["Non-advanced: 0 low, 1 int-1, 2 int-2", "Advanced: ≤ 0 AdvSM-1, 1 AdvSM-2, 2–3 AdvSM-3, 4–5 AdvSM-4"], "Confirmed systemic mastocytosis.", "Prognosis only; no management recommendations.");
TOOL_INFO["slnb-melanoma"] = i("ASCO/SSO 2017 guidance on SLNB by melanoma thickness and on management after a positive node.", "Read the summary.", ["T1a: not recommended", "T2–T3: recommended"], "Cutaneous melanoma.", "Decision support only.");
for (const id of ["regiscar", "blood-volume", "cci-platelets", "reid-colposcopic", "rbc-units-screen", "sickle-rbc-exchange", "plasmapheresis", "malt-ipi", "plasma-dose", "pbsc-collection", "gleason-isup", "cryo-fibrinogen", "swede", "rhig-dose", "iut-volume", "neonatal-partial-exchange", "dli-volume", "gi-gpa", "acute-leukemia-workup", "small-renal-masses", "mars", "slnb-melanoma"]) TOOL_INFO[`path-${id}`] = TOOL_INFO[id];
TOOL_INFO["dipss"] = i("Prognostic score for primary myelofibrosis; DIPSS Plus adds karyotype, platelets and transfusion need.", "Tick the features; say whether karyotype is known.", ["DIPSS: 0 low … 5–6 high", "Plus: 0 low … 4–6 high"], "Primary myelofibrosis, at diagnosis or later.", "No molecular data; MIPSS70 or GIPSS if mutations are known.");
TOOL_INFO["cns-ipi"] = i("Six-item index for CNS relapse risk in DLBCL.", "Tick the features present.", ["0–1: 0.6%", "2–3: 3.4%", "4–6: 10.2%"], "DLBCL treated with R-CHOP.", "Use the local LDH upper limit.");
TOOL_INFO["mipss70"] = i("Mutation-enhanced prognostic score for primary myelofibrosis; MIPSS70+ v2.0 adds karyotype.", "Choose the version, then fill the items labelled for it.", ["MIPSS70: 0–1 low, ≥ 5 high", "70+: 0 very low … ≥ 9 very high"], "Transplant-age patients (≤ 70 y).", "Score only one HMR level.");
TOOL_INFO["nafld-activity"] = i("Histological activity grade (steatosis, inflammation, ballooning) on liver biopsy.", "Choose each biopsy grade.", ["0 none", "1–2 mild", "3–5 moderate", "6–8 marked"], "NAFLD / MASLD liver biopsies.", "Not a substitute for the diagnosis of MASH; fibrosis is staged separately.");
TOOL_INFO["mysec-pm"] = i("Prognostic model for myelofibrosis after PV or ET.", "Enter age and tick the features; the score keeps one decimal.", ["< 11 low", "11–< 14 int-1", "14–< 16 int-2", "≥ 16 high"], "Post-PV and post-ET myelofibrosis.", "Not for primary myelofibrosis.");
TOOL_INFO["nccn-ipi"] = i("Enhanced IPI for DLBCL in the rituximab era.", "Choose age and LDH ratio; tick the rest.", ["0–1 low", "2–3 low-int", "4–5 high-int", "6–8 high"], "DLBCL on rituximab-based therapy.", "Extranodal item means involvement of the named sites.");
TOOL_INFO["who-pv"] = i("WHO 5th edition criteria for polycythemia vera.", "Tick the criteria present.", ["M1 + M2 + M3", "or M1 + M2 + low EPO"], "Suspected polycythemia vera.", "The marrow waiver can miss early fibrosis.");
TOOL_INFO["gipss"] = i("Prognostic score for primary myelofibrosis from karyotype and mutations only.", "Choose the karyotype and tick the mutations.", ["0 low", "1 int-1", "2 int-2", "≥ 3 high"], "Primary myelofibrosis.", "Uses no clinical variables.");
TOOL_INFO["icc-pmf"] = i("ICC 2022 criteria for prefibrotic and overt primary myelofibrosis.", "Choose the fibrosis grade and tick the criteria.", ["All 3 major + ≥ 1 minor"], "Suspected PMF.", "Minor criteria need two consecutive determinations.");
TOOL_INFO["mesothelioma-treatment"] = i("ASCO 2018 guidance on diagnosing, staging and treating pleural mesothelioma.", "Read the summary.", ["PS 0–1: pemetrexed + platinum ± bevacizumab"], "Malignant pleural mesothelioma.", "Predates first-line nivolumab + ipilimumab.");
for (const id of ["cockcroft-gault", "bmi-bsa", "mdrd-gfr", "ideal-body-weight", "mme", "steroid-conversion", "sodium-correction-rate", "opiate-conversion", "local-anesthetic-dose", "bedside-schwartz", "hydroxychloroquine-dose", "basal-energy", "ciwa-b", "acetaminophen-nac", "phenytoin-correction", "hfa-icos-her2", "intraop-fluids", "insulin-sensitivity", "antivenom-crofab", "atropine-dosing", "body-fluid-balance", "cryo-fibrinogen", "digifab", "dli-volume", "ethanol-estimate", "fomepizole", "hfa-icos-anthracycline", "hfa-icos-raf-mek", "hfa-icos-cml", "hfa-icos-myeloma", "hfa-icos-vegf", "hiet", "paxlovid", "iut-volume", "rhig-dose", "naloxone-drip", "neonatal-partial-exchange", "periop-anticoagulation", "pbsc-collection", "plasma-dose", "myeloma-bone-agents", "tnk-dosing", "tpa-dosing", "myeloma-treatment"]) TOOL_INFO[`pharm-${id}`] = TOOL_INFO[id];
TOOL_INFO["ckd-epi"] = i("Race-free CKD-EPI equations estimating GFR from creatinine, cystatin C, or both.", "Choose sex, age and the equation, then enter creatinine (mg/dL; µmol/L ÷ 88.4) and/or cystatin C (mg/L).", ["G1: ≥ 90 normal or high", "G2: 60–89 mildly decreased", "G3a: 45–59", "G3b: 30–44", "G4: 15–29 severely decreased", "G5: < 15 kidney failure"], "Staging CKD and renal drug dosing in adults with stable kidney function.", "Not valid in AKI or unstable creatinine; extremes of muscle mass skew creatinine-based results. De-index (× BSA / 1.73) for some drug dosing.");
TOOL_INFO["ascvd-pce"] = i("Pooled Cohort Equations estimating 10-year risk of a first hard ASCVD event (MI, coronary death, stroke).", "Enter sex, age, race, total and HDL cholesterol, systolic BP and tick BP treatment, diabetes and smoking.", ["Low: < 5%", "Borderline: 5–7.4%", "Intermediate: 7.5–19.9%", "High: ≥ 20%"], "Primary prevention in adults 40–79 without ASCVD, to guide statin discussion.", "Not for known ASCVD, LDL-C ≥ 190 mg/dL or age outside 40–79. Other races use the White equations; may overestimate risk in some groups.");
TOOL_INFO["ascvd-statin"] = i("Decision algorithm placing any adult into a statin benefit group, with or without known ASCVD.", "Tick known ASCVD and diabetes, enter age and LDL-C; add the 10-year PCE risk when asked.", ["Known ASCVD, age ≤ 75: high-intensity statin", "LDL-C ≥ 190: high-intensity statin", "Diabetes, 40–75: moderate intensity", "Risk ≥ 7.5%: moderate to high intensity", "Risk 5–7.4%: moderate intensity reasonable", "Risk < 5%: lifestyle"], "Deciding whether to start a statin and at what intensity.", "High intensity = atorvastatin 40–80 or rosuvastatin 20–40 mg. Individualize outside the benefit groups.");
TOOL_INFO["levothyroxine-dose"] = i("Full replacement levothyroxine dose at 1.6 mcg/kg/day, rounded to a tablet strength.", "Enter body weight in kg (lb ÷ 2.2046).", ["Dose: 1.6 mcg/kg/day", "Example 70 kg: 112 mcg/day", "Need > 200–300 mcg/day: suspect malabsorption or nonadherence"], "Starting therapy in healthy, non-elderly adults with overt primary hypothyroidism.", "Age > 60–65 or coronary disease: start 12.5–50 mcg/day and titrate. IV dose ≈ 70% of oral. Recheck TSH 6–8 weeks after a change.");
TOOL_INFO["gir"] = i("Glucose infusion rate delivered by an IV dextrose infusion.", "Enter dextrose %, infusion rate (mL/h) and weight (kg). GIR = % × mL/h ÷ (6 × kg).", ["Term neonate target: 4–6 mg/kg/min", "Preterm target: 6–8 mg/kg/min", "Need > 8–10 mg/kg/min: work up hyperinsulinism"], "Neonatal hypoglycemia, parenteral nutrition and dextrose infusions.", "Peripheral IV dextrose generally ≤ 12.5%. Add all dextrose sources.");
TOOL_INFO["cholesterol-management"] = i("AHA/ACC multisociety cholesterol guideline summarised as a decision path.", "Follow the steps in order: clinical ASCVD, LDL-C ≥ 190, diabetes, then 10-year risk.", ["Clinical ASCVD: high-intensity statin", "LDL-C ≥ 190: high-intensity statin", "Risk 7.5–19.9%: moderate-intensity statin", "Risk ≥ 20%: high-intensity statin"], "Lipid management in adults for primary and secondary prevention.", "Use risk enhancers or CAC to refine borderline and intermediate decisions.");
TOOL_INFO["cvd-primary-prevention"] = i("ACC/AHA primary prevention guideline as a checklist by domain.", "Work through risk assessment, lipids, blood pressure, diabetes, aspirin and lifestyle.", ["BP stage 1 with risk ≥ 10%: start medicine", "BP stage 2: start medicine", "BP goal: < 130/80", "Activity: ≥ 150 min/week moderate"], "Adults without known cardiovascular disease.", "Aspirin is not routine at age > 70 or with high bleeding risk.");
for (const id of ["ciwa-ar", "cows", "bfcrs", "dsm5-mdd", "moca", "pawss", "epds", "rass", "cam-icu", "aims", "ciwa-b", "abbey-pain", "awol", "bam", "baws", "cage", "capd", "acep-psych", "dire", "dast-10", "eat-sleep-console", "gmaws", "heads-ed", "iwg2-alzheimer", "katz-adl", "nincds-adrda", "ort", "ort-oud", "stanford-sleepiness", "crafft"]) TOOL_INFO[`psych-${id}`] = TOOL_INFO[id];
TOOL_INFO["phq-9"] = i("Nine-item self-report questionnaire grading depression severity over the last 2 weeks.", "Rate each item from not at all (0) to nearly every day (3).", ["0–4: minimal", "5–9: mild", "10–14: moderate", "15–19: moderately severe", "20–27: severe"], "Depression screening and monitoring in primary care and psychiatry.", "Any positive answer on item 9 needs a same-day suicide risk assessment.");
TOOL_INFO["gad-7"] = i("Seven-item self-report questionnaire grading anxiety severity over the last 2 weeks.", "Rate each item from not at all (0) to nearly every day (3).", ["0–4: minimal", "5–9: mild", "10–14: moderate", "15–21: severe"], "Screening for generalized anxiety and tracking response.", "≥ 8 may be used for panic, social anxiety and PTSD. Not a diagnosis.");
TOOL_INFO["audit-c"] = i("Three-question alcohol screen from the full AUDIT.", "Choose sex and answer the three questions.", ["Men ≥ 4: positive", "Women ≥ 3: positive", "≥ 7: possible alcohol use disorder"], "Routine screening for unhealthy alcohol use.", "A positive screen needs the full AUDIT or a clinical interview.");
TOOL_INFO["asrs"] = i("Part A screener of the WHO Adult ADHD Self-Report Scale.", "Rate how often each symptom occurred in the past 6 months.", ["≥ 4 items in range: positive", "< 4: negative"], "Screening adults for ADHD.", "Items 1–3 count from 'sometimes'; items 4–6 from 'often'. Diagnosis needs a clinical interview.");
TOOL_INFO["c-ssrs"] = i("Screener version of the Columbia Suicide Severity Rating Scale; risk by rule, not a sum.", "Tick each question answered yes; ask Q3–5 only if Q2 is yes.", ["High: Q4, Q5 or behaviour in 3 months", "Moderate: Q3 or older behaviour", "Low: Q1 or Q2 only"], "Suicide risk screening in ED, inpatient and outpatient care.", "A screen guides urgency; it does not replace a full clinical risk assessment.");
TOOL_INFO["amt-10"] = i("Ten-question bedside test of cognition in older adults.", "Tick each question answered correctly; give the recall address after question 2.", ["0–3: severe impairment", "4–6: moderate impairment", "7–10: normal"], "Screening for cognitive impairment, delirium or dementia.", "Many sources use < 8 as abnormal. Confounded by deafness, dysphasia, education and language.");
TOOL_INFO["mdq"] = i("Self-report screen for lifetime bipolar spectrum symptoms.", "Tick the symptoms, then answer the same-period and problem questions.", ["Positive: ≥ 7 items + same period + moderate or serious problem"], "Screening patients with depression for bipolar disorder before antidepressants.", "Negative screen does not rule out bipolar II.");
TOOL_INFO["madrs"] = i("Ten-item clinician-rated scale of depression severity, sensitive to change.", "Rate each item 0–6 using the anchors.", ["0–6: normal", "7–19: mild", "20–34: moderate", "35–60: severe"], "Grading depression and tracking treatment response.", "Response: ≥ 50% fall; remission: ≤ 10. Suicidal thoughts ≥ 4 need immediate assessment.");
TOOL_INFO["dsm5-bipolar"] = i("DSM-5 criteria for manic and hypomanic episodes, giving bipolar I or II.", "Tick the mood criterion, choose duration and tick B symptoms and the other criteria.", ["Bipolar I: ≥ 1 manic episode", "Bipolar II: hypomanic + major depressive episode, never manic"], "Structuring a diagnostic assessment for bipolar disorder.", "Irritable-only mood needs 4 B symptoms. Clinical judgement and history are essential.");
TOOL_INFO["ace-score"] = i("Ten-item count of abuse, neglect and household dysfunction before age 18.", "Tick each experience that occurred.", ["0: none", "1–3: increased risk", "≥ 4: high risk"], "Trauma-informed care and risk awareness.", "Does not predict a specific outcome or weigh severity and protective factors.");
TOOL_INFO["gds-15"] = i("Fifteen-item yes/no screen for depression in older adults.", "Tick each depressive answer (the wording shows the scoring answer).", ["0–4: normal", "5–7: mild", "8–9: moderate", "10–15: severe"], "Depression screening in older adults.", "Less reliable with moderate to severe dementia.");
TOOL_INFO["ham-a"] = i("Fourteen-item clinician-rated scale of anxiety severity.", "Rate each item from not present (0) to very severe (4).", ["≤ 17: mild", "18–24: mild to moderate", "25–30: moderate to severe", "> 30: severe"], "Grading anxiety and tracking treatment response.", "Overlaps with depressive and somatic symptoms.");
TOOL_INFO["amt-4"] = i("Four-question short form of the Abbreviated Mental Test.", "Tick each question answered correctly.", ["4: normal", "< 4: abnormal"], "Rapid cognitive screen on admission of older adults.", "Abnormal results need a fuller test (AMT-10, 4AT, MoCA).");
TOOL_INFO["bars"] = i("Single-item observer scale of agitation and sedation.", "Choose the level that best matches the observed behaviour.", ["1–3: sedated", "4: normal", "5–6: agitated", "7: violent"], "Agitation in ED and psychiatric settings, and response to sedation.", "Recheck after interventions.");
TOOL_INFO["dds-17"] = i("Seventeen-item measure of diabetes-related distress with four subscales.", "Rate each item from not a problem (1) to very serious (6).", ["< 2.0: little or none", "2.0–2.9: moderate", "≥ 3.0: high"], "Adults with diabetes, alongside depression screening.", "Subscales show where to target support.");
TOOL_INFO["dsm5-bed"] = i("DSM-5 criteria for binge eating disorder with severity by weekly episodes.", "Tick the criteria and enter episodes per week.", ["Mild: 1–3/week", "Moderate: 4–7/week", "Severe: 8–13/week", "Extreme: ≥ 14/week"], "Assessing recurrent binge eating.", "Exclude bulimia nervosa (compensatory behaviour).");
TOOL_INFO["dsm5-ptsd"] = i("DSM-5 criteria for PTSD in adults, adolescents and children over 6.", "Tick exposure, symptoms in each cluster and the duration, distress and exclusion criteria.", ["A: ≥ 1", "B: ≥ 1", "C: ≥ 1", "D: ≥ 2", "E: ≥ 2"], "Structuring a diagnostic assessment after trauma.", "Children ≤ 6 use separate criteria.");
TOOL_INFO["pss-3"] = i("Three-question ED-SAFE universal suicide screen.", "Tick yes answers and choose when the last attempt was.", ["Positive: thoughts of suicide or lifetime attempt", "Negative: neither"], "Universal suicide screening in the emergency department.", "Refused answers need clinician review. Positive screens need a full risk assessment.");
TOOL_INFO["mdi"] = i("WHO Major Depression Index: severity score plus a DSM-IV diagnostic algorithm.", "Rate each item over the past 2 weeks from at no time (0) to all the time (5).", ["< 20: no depression", "20–24: mild", "25–29: moderate", "≥ 30: severe"], "Screening and grading depression.", "Item 6 above 0 needs a suicide risk assessment.");
TOOL_INFO["dyspepsia-management"] = i("ACG/CAG dyspepsia guideline as a stepwise pathway.", "Follow the steps by age, H. pylori result and response to treatment.", ["Age ≥ 60: endoscopy", "Age < 60: test and treat H. pylori", "Then PPI, TCA, prokinetic"], "Adults with dyspepsia.", "Consider endoscopy case by case under 60 with significant alarm features.");
TOOL_INFO["pc-ptsd-5"] = i("Five-item primary care screen for PTSD.", "Tick trauma exposure, then each symptom in the past month.", ["≥ 4: positive", "< 4: negative"], "PTSD screening in primary care.", "Some settings use ≥ 3 for higher sensitivity.");
TOOL_INFO["qids-sr16"] = i("Sixteen-item self-rated scale covering the nine DSM depression domains.", "Rate each item 0–3; the highest sleep, weight and psychomotor items count.", ["0–5: none", "6–10: mild", "11–15: moderate", "16–20: severe", "21–27: very severe"], "Measuring depression severity and treatment response.", "Item 12 at 1 or more needs a suicide risk assessment.");
TOOL_INFO["rome-iv-ibs"] = i("Rome IV diagnostic criteria for irritable bowel syndrome with subtype.", "Tick the pain and associated criteria and enter the share of hard and loose stools.", ["IBS-C: > 25% hard, < 25% loose", "IBS-D: > 25% loose, < 25% hard", "IBS-M: both > 25%", "IBS-U: neither"], "Diagnosing IBS in patients with chronic abdominal pain.", "Check alarm features first.");
TOOL_INFO["smast"] = i("Thirteen-item short form of the Michigan Alcoholism Screening Test.", "Tick each answer that scores (the wording shows the scoring answer).", ["0–2: low risk", "3: borderline", "≥ 4: high risk"], "Screening adults for alcohol abuse.", "Lifetime questions: may stay positive after recovery.");
TOOL_INFO["smast-g"] = i("Ten-item geriatric version of the Short Michigan Alcoholism Screening Test.", "Tick each yes answer.", ["0–1: negative", "≥ 2: alcohol problem likely"], "Screening older adults for alcohol problems.", "Follow a positive screen with an interview.");
TOOL_INFO["scoff"] = i("Five-question screen for anorexia and bulimia nervosa.", "Tick each yes answer.", ["0–1: negative", "≥ 2: positive"], "Screening for eating disorders in primary care.", "A screen only; confirm with clinical assessment.");
for (const id of ["ideal-body-weight", "stop-bang", "ariscat", "steroid-conversion", "curb-65", "abg-analyzer", "sofa-2", "gupta-resp-failure", "geneva-revised", "aa-gradient", "mayo-spn", "gupta-pneumonia", "six-mwd", "nsclc-adjuvant", "airq", "api", "bova", "la-nsclc-rt", "drip", "du-bois-ipf", "delta-p", "egri", "vaco", "gap-ipf", "heaven", "hestia", "hfa-icos-raf-mek", "irae-pneumonitis", "paxlovid", "katz-adl", "khorana", "lent", "manchester-sclc", "mapi", "mallampati", "murray-lung", "oxygenation-index", "pars", "pediatric-asthma-score", "pass", "pews", "ett-size", "ins-outs", "piama", "rads-inhalation", "rapid-pleural", "resp-ecmo", "rdos", "respiratory-score-asthma", "ribscore", "scarf", "sf-ratio", "sbrt-early-nsclc", "stumbl", "trip-cast", "mesothelioma-treatment", "sclc-treatment", "vexus", "villalta", "westley-croup"]) TOOL_INFO[`pulm-${id}`] = TOOL_INFO[id];
TOOL_INFO["pulm-vaco-patients"] = TOOL_INFO["vaco"];
TOOL_INFO["wells-pe"] = i("Seven-item clinical rule for the pre-test probability of pulmonary embolism.", "Tick each item present.", ["0–1: low", "2–6: moderate", "≥ 7: high", "≤ 4: PE unlikely", "> 4: PE likely"], "Suspected PE before D-dimer or imaging.", "The 'PE most likely' item is subjective.");
TOOL_INFO["perc"] = i("Eight criteria that rule out PE without testing when pre-test probability is low.", "Tick each criterion present.", ["0 of 8: PERC negative", "≥ 1: PERC positive"], "Low-gestalt suspected PE in the ED.", "Only for pre-test probability < 15%; not validated in pregnancy.");
TOOL_INFO["psi-port"] = i("Pneumonia Severity Index: 20 variables predicting 30-day CAP mortality.", "Enter age and sex and tick each finding.", ["Class I: age ≤ 50, no risk factors", "Class II: ≤ 70", "Class III: 71–90", "Class IV: 91–130", "Class V: > 130"], "Admission decisions in adult community-acquired pneumonia.", "Age-weighted: may under-rate severity in young patients.");
TOOL_INFO["pesi"] = i("Eleven-item index of 30-day mortality after pulmonary embolism.", "Enter age and tick each finding.", ["Class I: ≤ 65", "Class II: 66–85", "Class III: 86–105", "Class IV: 106–125", "Class V: > 125"], "Selecting PE patients for outpatient care.", "Does not include RV function or troponin.");
TOOL_INFO["lights-criteria"] = i("Classifies pleural fluid as exudate when any of three protein/LDH criteria are met.", "Enter pleural and serum protein and LDH and the LDH upper limit.", ["Any criterion met: exudate", "None met: transudate"], "Working up a pleural effusion after thoracentesis.", "Misclassifies about 25% of transudates on diuretics as exudates.");
TOOL_INFO["pack-years"] = i("Cumulative smoking exposure: packs per day × years smoked.", "Enter packs or cigarettes per day and years.", ["≥ 20: meets USPSTF screening threshold", "< 20: below threshold"], "Lung cancer screening eligibility and risk.", "Self-report often underestimates exposure.");
TOOL_INFO["pf-ratio"] = i("PaO2 divided by FiO2, a measure of oxygenation.", "Enter PaO2 and FiO2 (and PEEP for ARDS ranges).", ["> 300: normal or mild impairment", "201–300: mild ARDS range", "101–200: moderate", "≤ 100: severe"], "Ventilated or hypoxaemic patients.", "ARDS staging requires PEEP/CPAP ≥ 5.");
TOOL_INFO["years-pe"] = i("Three items plus a D-dimer threshold that changes with them.", "Tick the YEARS items and enter D-dimer.", ["0 items: excluded if D-dimer < 1000", "≥ 1 item: excluded if D-dimer < 500"], "Suspected PE, including pregnancy.", "Not for haemodynamically unstable patients.");
TOOL_INFO["age-adjusted-d-dimer"] = i("D-dimer cut-off of age × 10 ng/mL (FEU) above age 50.", "Enter age, units and optionally the result.", ["Below cut-off: VTE excluded", "At or above: imaging"], "Unlikely or low pre-test probability VTE.", "Do not use with high pre-test probability.");
TOOL_INFO["copd-cat"] = i("Eight-item questionnaire on the impact of COPD.", "Rate each item 0–5.", ["0–9: low", "10–20: medium", "21–30: high", "31–40: very high"], "Symptom assessment and GOLD grouping.", "Patient-reported; not diagnostic.");
TOOL_INFO["rox-index"] = i("(SpO2/FiO2) ÷ respiratory rate on high-flow nasal oxygen.", "Enter SpO2, FiO2, rate and time on HFNC.", ["≥ 4.88: success likely", "< 2.85 / 3.47 / 3.85 at 2/6/12 h: failure likely"], "Patients with acute hypoxaemic failure on HFNC.", "Derived in pneumonia; repeat over time.");
TOOL_INFO["spesi"] = i("Six-item simplified PESI.", "Tick each item.", ["0: low risk", "≥ 1: high risk"], "Selecting PE patients for outpatient care.", "Combine with RV assessment for intermediate risk.");
TOOL_INFO["4peps"] = i("Clinical score that sets which D-dimer threshold, if any, rules out PE.", "Choose age and tick each item.", ["< 0: very low", "0–5: low", "6–12: moderate", "≥ 13: high"], "Suspected PE in the ED.", "Not validated in pregnancy.");
TOOL_INFO["4c-mortality"] = i("ISARIC 4C score for in-hospital COVID-19 mortality.", "Choose each variable.", ["0–3: low", "4–8: intermediate", "9–14: high", "≥ 15: very high"], "Hospitalised adults with COVID-19.", "Derived pre-vaccination.");
TOOL_INFO["ais-inhalation"] = i("Bronchoscopic grade 0–4 of inhalation injury.", "Choose the bronchoscopic findings.", ["0: none", "1: mild", "2: moderate", "3: severe", "4: massive"], "Burns patients with suspected inhalation injury.", "Bronchoscopy may underestimate distal injury.");
TOOL_INFO["adhere"] = i("Tree using BUN, systolic BP and creatinine for in-hospital HF mortality.", "Enter BUN and SBP; creatinine if asked.", ["Low: 2.1%", "Intermediate: 5.5–6.4%", "High: 21.9%"], "Admitted acute decompensated heart failure.", "Uses admission values only.");
TOOL_INFO["bap-65"] = i("BUN, mental status, pulse and age 65 for COPD exacerbation.", "Tick each item.", ["Class I–II: low", "Class III: intermediate", "Class IV–V: high"], "Hospitalised COPD exacerbations.", "Classes I and II differ only by age.");
TOOL_INFO["berlin-ards"] = i("Berlin definition of ARDS with severity by P/F ratio.", "Tick the criteria and enter PaO2 and FiO2.", ["Mild: 201–300", "Moderate: 101–200", "Severe: ≤ 100"], "Diagnosing and grading ARDS.", "Requires PEEP/CPAP ≥ 5.");
TOOL_INFO["bode"] = i("BMI, obstruction, dyspnoea and exercise index for COPD survival.", "Choose each component.", ["0–2: ~80% 4-year survival", "3–4: ~67%", "5–6: ~57%", "7–10: ~18%"], "Prognosis in stable COPD.", "Needs a 6-minute walk test.");
TOOL_INFO["cpis"] = i("Clinical Pulmonary Infection Score for ventilator-associated pneumonia.", "Choose each finding; add 72-h items when available.", ["≤ 6: VAP less likely", "> 6: suggests VAP"], "Ventilated patients with suspected VAP.", "Modest accuracy; inter-observer variation.");
TOOL_INFO["chosen"] = i("Age, SpO2 and albumin to identify COVID patients safe for discharge.", "Choose each item.", ["≥ 30: discharge possible", "< 30: admit or monitor"], "ED COVID-19 disposition.", "Use the modified version if albumin is not available.");
TOOL_INFO["corc"] = i("COVID-19 Rule Out Criteria for SARS-CoV-2 probability.", "Tick each item.", ["≤ 0: negative", "≥ 1: test"], "Deciding on COVID testing.", "Performance depends on prevalence.");
TOOL_INFO["acep-cap"] = i("ACEP clinical policy on adult community-acquired pneumonia in the ED.", "Review the recommendations.", ["Level B: PSI for discharge", "Level C: other items"], "ED management of CAP.", "A policy summary, not a score.");
TOOL_INFO["dash-vte"] = i("D-dimer, age, sex and hormone score for recurrent VTE.", "Tick each item.", ["≤ 1: 3.1%/year", "2: 6.4%/year", "≥ 3: 12.3%/year"], "Deciding anticoagulation duration after unprovoked VTE.", "D-dimer must be measured off anticoagulation.");
TOOL_INFO["decaf"] = i("Dyspnoea, eosinopenia, consolidation, acidaemia and AF score for COPD exacerbation.", "Choose dyspnoea and tick each item.", ["0–1: low", "2: intermediate", "3–6: high"], "Hospitalised COPD exacerbations.", "Uses eMRCD at baseline, not on admission.");
TOOL_INFO["fleischner"] = i("Fleischner recommendations for incidental pulmonary nodules on CT.", "Choose nodule type, number, size and risk.", ["Solid < 6 mm: no or optional follow-up", "Larger or subsolid: CT follow-up"], "Incidental nodules in adults ≥ 35.", "Not for screening, cancer or immunosuppression.");
TOOL_INFO["gold-copd"] = i("GOLD spirometric grade and ABE group for COPD.", "Enter spirometry, exacerbations and mMRC or CAT.", ["GOLD 1: FEV1 ≥ 80%", "GOLD 2: 50–79%", "GOLD 3: 30–49%", "GOLD 4: < 30%", "Group E: ≥ 2 moderate or 1 hospitalised"], "Classifying COPD and choosing initial therapy.", "Requires post-bronchodilator FEV1/FVC < 0.70.");
TOOL_INFO["gwtg-hf"] = i("Get With The Guidelines heart failure score for in-hospital mortality.", "Enter vitals and labs and tick comorbidities.", ["≤ 33: < 1%", "34–50: 1–5%", "> 50: > 5%"], "Admitted heart failure patients.", "Uses admission values.");
TOOL_INFO["hacor"] = i("Heart rate, acidosis, consciousness, oxygenation and rate after 1 h of NIV.", "Enter the values at 1 h.", ["≤ 5: low risk", "> 5: high risk of NIV failure"], "Hypoxaemic patients on NIV.", "Reassess over time.");
TOOL_INFO["impede-vte"] = i("VTE risk score in multiple myeloma.", "Tick and choose each factor.", ["≤ 3: low", "4–7: intermediate", "≥ 8: high"], "Thromboprophylaxis choice in myeloma.", "Shows points only; percentages not shown.");
TOOL_INFO["improve-bleeding"] = i("IMPROVE bleeding risk in medical inpatients.", "Choose and tick each factor.", ["< 7: lower risk", "≥ 7: high risk"], "Before pharmacological thromboprophylaxis.", "Weigh against VTE risk.");
TOOL_INFO["improve-vte"] = i("IMPROVE 3-month VTE risk in medical inpatients.", "Tick each factor.", ["0–1: low", "2–3: moderate", "≥ 4: high"], "Deciding thromboprophylaxis.", "Shows points only.");
TOOL_INFO["improvedd"] = i("IMPROVE VTE score plus D-dimer.", "Tick each factor.", ["< 2: low", "≥ 2: increased", "≥ 4: high"], "Deciding inpatient and extended prophylaxis.", "D-dimer must be elevated ≥ 2 × ULN.");
TOOL_INFO["lace-index"] = i("Length of stay, acuity, comorbidity and ED visits for readmission risk.", "Choose each component.", ["0–4: low", "5–9: moderate", "≥ 10: high"], "Discharge planning.", "Charlson index must be calculated separately.");
TOOL_INFO["lips"] = i("Lung Injury Prediction Score for ARDS risk.", "Tick predisposing conditions and modifiers.", ["≤ 4: low risk", "> 4: high risk"], "Early identification of ARDS risk.", "Low positive predictive value.");
TOOL_INFO["macocha"] = i("Seven-item score for difficult intubation in the ICU.", "Tick each factor.", ["0–2: low risk", "≥ 3: high risk"], "Planning ICU intubation.", "Prepare for difficulty regardless.");
TOOL_INFO["mmrc"] = i("Modified MRC breathlessness grade 0–4.", "Choose the description that fits.", ["0–1: less symptoms", "≥ 2: more symptoms"], "COPD symptom assessment.", "Measures activity limitation only.");
TOOL_INFO["mulbsta"] = i("Six-item score for 90-day viral pneumonia mortality.", "Tick and choose each item.", ["0–11: low", "≥ 12: high"], "Viral pneumonia, including COVID-19.", "Derived in a single centre.");
TOOL_INFO["nivo-score"] = i("Mortality score for COPD exacerbation on NIV.", "Tick and choose each item.", ["0–2: low", "3–4: medium", "5–6: high", "7–9: very high"], "COPD patients starting NIV.", "Shows points only.");
TOOL_INFO["ottawa-copd"] = i("Ottawa COPD risk scale for 30-day serious adverse events.", "Tick each item.", ["0: low", "1–2: medium", "3–4: high", "≥ 5: very high"], "ED disposition in COPD exacerbation.", "Shows points only.");
TOOL_INFO["piro-cap"] = i("Predisposition, insult, response and organ dysfunction score for severe CAP.", "Tick each item.", ["0–2: low", "3: mild", "4: high", "5–8: very high"], "ICU patients with CAP.", "Shows points only.");
TOOL_INFO["preset"] = i("PRESET score for mortality on ECMO for ARDS.", "Choose each variable.", ["Class I: 0–5", "Class II: 6–9", "Class III: 10–15"], "Patients considered for VV-ECMO.", "Use pre-ECMO values.");
TOOL_INFO["priest"] = i("PRIEST score for adverse outcome in suspected COVID-19.", "Choose each item.", ["≤ 4: low risk", "> 4: higher risk"], "ED disposition in suspected COVID.", "Shows points only.");
TOOL_INFO["qcsi"] = i("Three-item score for 24-h critical respiratory illness in COVID-19.", "Choose each item.", ["0–3: low", "4–6: low-intermediate", "7–9: high-intermediate", "10–12: high"], "Admitted COVID-19 patients.", "Uses the worst values in the first 4 h.");
TOOL_INFO["rsbi"] = i("Respiratory rate ÷ tidal volume (L) during a spontaneous breathing trial.", "Enter rate and tidal volume.", ["< 105: weaning likely to succeed", "≥ 105: likely to fail"], "Readiness for extubation.", "Measure off pressure support.");
TOOL_INFO["reveal-2"] = i("REVEAL 2.0 risk score for pulmonary arterial hypertension.", "Choose and tick each item.", ["≤ 6: low", "7–8: intermediate", "≥ 9: high"], "Follow-up of WHO group 1 PAH.", "Shows points only.");
TOOL_INFO["riete-bleeding"] = i("RIETE score for major bleeding on anticoagulation for VTE.", "Tick each item.", ["0: low", "1–4: intermediate", "> 4: high"], "Starting anticoagulation for VTE.", "Shows points only.");
TOOL_INFO["scap"] = i("Severe Community-Acquired Pneumonia score.", "Tick each item.", ["0–9: low", "10–19: intermediate", "≥ 20: high"], "ED CAP needing ICU.", "Weighted major and minor criteria.");
TOOL_INFO["smart-cop"] = i("Score for need of intensive respiratory or vasopressor support in CAP.", "Tick each item (age-adjusted thresholds).", ["0–2: low", "3–4: moderate", "5–6: high", "≥ 7: very high"], "Deciding ICU referral in CAP.", "Thresholds differ above age 50.");
TOOL_INFO["static-compliance"] = i("Tidal volume ÷ (plateau pressure − PEEP).", "Enter tidal volume, plateau and PEEP.", ["About 50–100 mL/cmH2O: normal", "Driving pressure > 15: higher ARDS mortality"], "Ventilated patients.", "Needs an inspiratory hold.");
TOOL_INFO["utah-covid"] = i("Age, comorbidity and vaccination score to prioritise COVID-19 therapeutics.", "Enter age and tick each factor.", ["At or above threshold: prioritise", "Below threshold: not prioritised"], "Allocating scarce outpatient COVID treatment.", "Thresholds vary with guideline version.");
TOOL_INFO["vte-bleed"] = i("Six-item bleeding score on anticoagulation for VTE.", "Tick each item.", ["< 2: low", "≥ 2: high"], "Deciding on extended anticoagulation.", "Validated after the first 30 days.");
for (const id of ["cockcroft-gault", "wells-pe", "rcri", "stop-bang", "wells-dvt", "caprini", "perc", "ariscat", "dasi", "gupta-mica", "pecarn-head", "charlson", "alvarado", "pesi", "canadian-ct-head", "pf-ratio", "opiate-conversion", "abg-analyzer", "lrinec", "aa-gradient", "asco-endocrine-hr", "aldrete", "aub-has2", "apfel", "air-score", "asa-ps", "bops", "braden", "cage", "canadian-cspine", "cts-6", "cheops", "c-diva", "colon-oxaliplatin-duration", "func-score", "geneva-revised", "gupta-pneumonia", "gupta-resp-failure", "esmo-hereditary-crc", "hunt-hess", "iota-simple", "ich-score", "intraop-fluids", "kings-college", "local-anesthetic-dose", "small-renal-masses", "neck-oral-oropharynx", "mess", "allowable-blood-loss", "mskcc-recurrence", "denver-bcvi", "mallampati", "murray-lung", "new-orleans-head", "nexus-cspine", "oakland", "parkland", "pas-appendicitis", "ett-size", "pedis", "peld", "periop-anticoagulation", "pons", "pittsburgh-knee", "possum", "pancreatic-curable", "opscc-rt", "renal-nephrometry", "rmi-ovarian", "acp-breast-screening", "slnb-melanoma", "sms-motor", "sins", "surgical-apgar", "twist", "flacc", "urine-output", "larynx-preservation", "vexus", "vaco", "wound-closure"]) TOOL_INFO[`gs-${id}`] = TOOL_INFO[id];
TOOL_INFO["gs-vaco-patients"] = TOOL_INFO["vaco"];
TOOL_INFO["child-pugh"] = i("Five-item score of cirrhosis severity.", "Choose bilirubin, albumin, INR, ascites and encephalopathy.", ["5–6: class A", "7–9: class B", "10–15: class C"], "Prognosis and surgical risk in cirrhosis.", "Ascites and encephalopathy grading is subjective.");
TOOL_INFO["meld-na-optn"] = i("MELD-Na as specified in the OPTN 2016 policy.", "Enter creatinine, bilirubin, INR, sodium and dialysis status.", ["≤ 9: 1.9% 3-month mortality", "10–19: 6.0%", "20–29: 19.6%", "30–39: 52.6%", "≥ 40: 71.3%"], "Liver transplant prioritisation (age ≥ 12).", "OPTN moved to MELD 3.0 in 2023.");
TOOL_INFO["fena"] = i("Percentage of filtered sodium excreted in urine.", "Enter serum and urine sodium and creatinine.", ["< 1%: prerenal", "1–2%: indeterminate", "> 2%: intrinsic renal"], "Oliguric acute kidney injury.", "Unreliable after diuretics, in CKD and with contrast or rhabdomyolysis.");
TOOL_INFO["apache-ii"] = i("ICU severity score from 12 physiological variables, age and chronic health.", "Enter the worst values in the first 24 h.", ["0–4: ~4% mortality (nonoperative)", "10–14: ~15%", "20–24: ~40%", "> 34: ~85%"], "Adults in the ICU.", "Mortality bands are approximate.");
TOOL_INFO["meld-na"] = i("MELD with sodium (Kim equation).", "Enter creatinine, bilirubin, INR, sodium and dialysis status.", ["< 10: ~2% 90-day mortality", "10–19: ~6%", "20–29: ~20%", "30–39: ~53%", "≥ 40: ~71%"], "Cirrhosis prognosis.", "Sodium is bounded to 125–140.");
TOOL_INFO["meld"] = i("Original MELD from creatinine, bilirubin and INR.", "Enter labs and dialysis status.", ["≤ 9: 1.9%", "10–19: 6.0%", "20–29: 19.6%", "30–39: 52.6%", "≥ 40: 71.3%"], "Cirrhosis prognosis outside the US.", "Values below 1 are set to 1.");
TOOL_INFO["abc-transfusion"] = i("Four-item score for massive transfusion in trauma.", "Tick each item.", ["0–1: unlikely", "≥ 2: likely"], "Early trauma resuscitation.", "Moderate sensitivity.");
TOOL_INFO["bclc"] = i("Stages HCC by tumour burden, liver function and performance status.", "Choose each item.", ["0: very early", "A: early", "B: intermediate", "C: advanced", "D: terminal"], "Treatment planning in hepatocellular carcinoma.", "Simplified; follow MDT advice.");
TOOL_INFO["bisap"] = i("Five-item early mortality score in acute pancreatitis.", "Tick each item.", ["0–2: lower risk", "≥ 3: increased risk"], "First 24 h of acute pancreatitis.", "Per-score mortality is approximate.");
TOOL_INFO["achalasia-acg"] = i("ACG guideline summary for achalasia.", "Review the recommendations.", ["Types I–II: PD, LHM or POEM", "Type III: POEM"], "Suspected or confirmed achalasia.", "A summary, not a score.");
TOOL_INFO["small-bowel-bleeding"] = i("ACG guideline summary for small bowel bleeding.", "Review the recommendations.", ["First-line after negative endoscopy: capsule endoscopy"], "Suspected mid-GI bleeding.", "A summary, not a score.");
TOOL_INFO["diastolic-shock-index"] = i("Heart rate divided by diastolic BP.", "Enter heart rate and diastolic BP.", ["≥ 2.2: higher mortality"], "Septic shock.", "Cut-off is approximate.");
TOOL_INFO["evendo"] = i("Lab and ascites score predicting oesophageal varices.", "Enter labs and tick ascites.", ["≤ 3.90: low risk", "> 3.90: screening EGD"], "Cirrhosis before screening endoscopy.", "Not for prior variceal bleeding.");
TOOL_INFO["fong-crs"] = i("Five-factor score after colorectal liver metastasis resection.", "Tick each factor.", ["0–2: low risk", "3–5: high risk"], "Colorectal liver metastases.", "Derived in the pre-modern chemotherapy era.");
TOOL_INFO["forrest"] = i("Endoscopic classification of peptic ulcer bleeding.", "Choose the finding.", ["Ia–IIa: endoscopic therapy", "IIb: consider clot removal", "IIc–III: no endoscopic therapy"], "Upper GI bleeding at endoscopy.", "Rebleeding rates are approximate.");
TOOL_INFO["geneva-vte-prophylaxis"] = i("Geneva Risk Score for VTE in medical inpatients.", "Tick each factor.", ["< 3: low risk", "≥ 3: high risk"], "Deciding thromboprophylaxis.", "Weigh against bleeding risk.");
TOOL_INFO["glasgow-imrie"] = i("Eight PANCREAS criteria within 48 h.", "Tick each criterion.", ["0–2: severe unlikely", "≥ 3: severe likely"], "Acute pancreatitis severity.", "Needs 48 h of data.");
TOOL_INFO["haps"] = i("Three admission findings that predict a harmless course.", "Tick each finding present.", ["None present: harmless", "Any present: not harmless"], "Admission in acute pancreatitis.", "Rules in a benign course only.");
TOOL_INFO["irae-colitis"] = i("CTCAE grading of checkpoint inhibitor colitis with ASCO management.", "Enter stools and tick findings.", ["G1: < 4 stools", "G2: 4–6 or symptoms", "G3: ≥ 7 or severe", "G4: life-threatening"], "Diarrhoea on immunotherapy.", "Exclude infection.");
TOOL_INFO["iss"] = i("Sum of squares of the three worst AIS regions.", "Choose the worst AIS for each region.", ["1–8: minor", "9–15: moderate", "16–24: serious", "≥ 25: severe", "AIS 6: ISS 75"], "Multiple trauma.", "Only one injury per region counts.");
TOOL_INFO["must"] = i("BAPEN Malnutrition Universal Screening Tool.", "Choose each item.", ["0: low", "1: medium", "≥ 2: high"], "Adults at admission and routinely.", "Screening, not diagnosis.");
TOOL_INFO["acute-pancreatitis-acg"] = i("ACG guideline summary for acute pancreatitis.", "Review the recommendations.", ["Diagnosis: ≥ 2 of 3 criteria"], "Managing acute pancreatitis.", "A summary, not a score.");
TOOL_INFO["lgib-acg"] = i("ACG guideline summary for acute lower GI bleeding.", "Review the recommendations.", ["Oakland ≤ 10: consider discharge"], "Managing lower GI bleeding.", "A summary, not a score.");
TOOL_INFO["mayo-uc"] = i("Mayo score of ulcerative colitis activity.", "Choose each subscore.", ["0–2: remission", "3–5: mild", "6–10: moderate", "11–12: severe"], "Ulcerative colitis activity and response.", "Endoscopy subscore needs sigmoidoscopy.");
TOOL_INFO["milan"] = i("Milan criteria for HCC transplant eligibility.", "Tick tumour burden and invasion.", ["Within: eligible", "Outside: consider expanded criteria"], "Liver transplant for HCC.", "Based on imaging.");
TOOL_INFO["mrecist"] = i("Response of viable (enhancing) HCC tumour.", "Enter diameter sums and tick findings.", ["CR: no enhancement", "PR: ≥ 30% decrease", "PD: ≥ 20% increase or new lesion", "SD: neither"], "HCC after locoregional or systemic therapy.", "Uses up to 5 target lesions.");
TOOL_INFO["nri"] = i("Nutritional Risk Index from albumin and weight change.", "Enter albumin (g/L) and weights.", ["> 100: not malnourished", "97.5–100: mild", "83.5–97.4: moderate", "< 83.5: severe"], "Preoperative nutrition risk.", "Albumin falls with inflammation.");
TOOL_INFO["os-mrs"] = i("Five-factor mortality score for gastric bypass.", "Tick each factor.", ["0–1: class A", "2–3: class B", "4–5: class C"], "Bariatric surgery planning.", "Derived in gastric bypass.");
TOOL_INFO["fistula-risk"] = i("Fistula Risk Score after pancreatoduodenectomy.", "Choose each item.", ["0: negligible", "1–2: low", "3–6: intermediate", "7–10: high"], "Intraoperative assessment at Whipple.", "Intraoperative inputs.");
TOOL_INFO["prague-cm"] = i("Prague C and M lengths for Barrett's oesophagus.", "Enter C and M in cm.", ["M < 3 cm: short segment", "M ≥ 3 cm: long segment"], "Endoscopic reporting of Barrett's.", "M must be at least C.");
TOOL_INFO["rts"] = i("Weighted coded GCS, SBP and respiratory rate.", "Enter GCS, SBP and rate.", ["RTS 7.84: ~98.8% survival", "T-RTS ≤ 11: trauma centre"], "Trauma triage and outcome.", "Coded values only.");
TOOL_INFO["ripasa"] = i("RIPASA score for appendicitis.", "Choose and tick each item.", ["< 5: unlikely", "5–7: low", "7.5–11.5: high", "≥ 12: definite"], "Suspected appendicitis, especially in Asian populations.", "Developed in Brunei.");
TOOL_INFO["rockall"] = i("Complete Rockall score after endoscopy.", "Choose each item.", ["≤ 2: low risk", "≥ 8: high risk"], "Upper GI bleeding after endoscopy.", "Mortality figures from derivation.");
TOOL_INFO["rockall-pre"] = i("Clinical Rockall before endoscopy.", "Choose age, shock and comorbidity.", ["0: low risk", "≥ 1: higher risk"], "Upper GI bleeding before endoscopy.", "Complete the full score after endoscopy.");
TOOL_INFO["shock-index"] = i("Heart rate divided by systolic BP.", "Enter heart rate and SBP.", ["0.5–0.7: normal", "> 0.9: abnormal", "≥ 1.0: shock likely"], "Trauma and haemorrhage.", "Affected by beta-blockers.");
TOOL_INFO["sipa"] = i("Age-adjusted shock index in children.", "Enter age, maximum HR and minimum SBP.", ["Above age cut-off: elevated"], "Children 4–16 after blunt trauma.", "Age 4–16 only.");
TOOL_INFO["saps-3"] = i("SAPS 3 score within 1 h of ICU admission.", "Choose and tick each item.", ["Score → predicted mortality %"], "ICU admission.", "Uses the general equation.");
TOOL_INFO["saps-ii"] = i("SAPS II from worst first-24 h values.", "Choose each item.", ["Score → predicted mortality %"], "ICU patients.", "Calibration varies.");
TOOL_INFO["tash"] = i("TASH score for massive transfusion.", "Choose and tick each item.", ["≥ 16: > 50% probability"], "Major trauma.", "Derived in German trauma registry.");
TOOL_INFO["tg18-cholangitis"] = i("Tokyo 2018 diagnosis and grading of cholangitis.", "Tick diagnostic, organ and moderate criteria.", ["Grade I: mild", "Grade II: moderate", "Grade III: severe"], "Suspected acute cholangitis.", "Grade III needs organ dysfunction.");
TOOL_INFO["tg18-cholecystitis"] = i("Tokyo 2018 diagnosis and grading of cholecystitis.", "Tick diagnostic, organ and moderate criteria.", ["Grade I: mild", "Grade II: moderate", "Grade III: severe"], "Suspected acute cholecystitis.", "Imaging confirms the diagnosis.");
TOOL_INFO["ukeld"] = i("UK Model for End-Stage Liver Disease.", "Enter INR, creatinine, bilirubin (µmol/L) and sodium.", ["≥ 49: meets UK listing criterion"], "UK liver transplant listing.", "SI units.");

// Cardiology
TOOL_INFO["heart-score"] = i("History, ECG, Age, Risk factors and Troponin score for chest pain.", "Choose each of the five items.", ["0–3: low", "4–6: moderate", "7–10: high"], "Adults with suspected ACS in the ED.", "Not for new ST elevation or unstable patients.");
TOOL_INFO["friedewald"] = i("LDL-C estimated from total cholesterol, HDL and triglycerides.", "Enter the lipid panel in mg/dL.", ["< 100: optimal", "130–159: borderline high", "≥ 190: very high"], "Routine lipid assessment.", "Invalid if TG > 400 mg/dL.");
TOOL_INFO["framingham-hard-chd"] = i("ATP III Framingham 10-year risk of MI or coronary death.", "Enter age, sex, lipids and BP; tick treatment and smoking.", ["< 10%: low", "10–20%: intermediate", "> 20%: high"], "Primary prevention, age 30–79.", "Not for established CVD.");
TOOL_INFO["padua"] = i("VTE risk in hospitalised medical patients.", "Tick each factor.", ["< 4: low risk", "≥ 4: high risk"], "Deciding thromboprophylaxis on medical wards.", "Weigh against bleeding risk.");
TOOL_INFO["score2"] = i("ESC SCORE2 10-year fatal and non-fatal CVD risk.", "Enter sex, age, BP, lipids (mmol/L), smoking and region.", ["Age < 50: < 2.5% / 2.5–7.5% / ≥ 7.5%", "Age 50–69: < 5% / 5–10% / ≥ 10%"], "Primary prevention, age 40–69.", "Not for ASCVD, diabetes, severe CKD or FH.");
TOOL_INFO["acc-aha-hf-stage"] = i("2022 AHA/ACC/HFSA stages of heart failure.", "Tick each finding present.", ["A: at risk", "B: pre-HF", "C: symptomatic HF", "D: advanced HF"], "Classifying HF across its course.", "The highest stage reached applies.");
TOOL_INFO["action-icu"] = i("Risk of complications needing ICU care in stable NSTEMI.", "Choose and tick each item.", ["≤ 1: 3.4%", "5: 9.3%", "≥ 14: ≥ 39.3%"], "Triage of initially stable NSTEMI.", "Local ICU thresholds vary.");
TOOL_INFO["adapt"] = i("2-hour accelerated diagnostic protocol using TIMI, ECG and troponin.", "Tick troponin, ECG and TIMI items.", ["Low: TIMI 0, normal ECG and troponin", "High: abnormal troponin or ECG"], "ED chest pain.", "Needs 0 h and 2 h troponin.");
TOOL_INFO["brugada-vt"] = i("Four-step algorithm for wide-complex tachycardia.", "Tick each step met.", ["Any step: VT", "No step: SVT with aberrancy"], "Regular wide-complex tachycardia.", "If in doubt, treat as VT.");
TOOL_INFO["cahp"] = i("Cardiac Arrest Hospital Prognosis score after OHCA.", "Enter age, times, pH and choose setting, rhythm and epinephrine.", ["< 150: low", "150–200: moderate", "> 200: high"], "OHCA with ROSC.", "Not alone for withdrawing care.");
TOOL_INFO["ccs-angina"] = i("Canadian Cardiovascular Society grading of angina.", "Choose the grade.", ["I: strenuous exertion only", "IV: any activity or at rest"], "Describing angina severity.", "Descriptive, not prognostic.");
TOOL_INFO["canadian-tia"] = i("7-day stroke risk after TIA.", "Tick clinical and ED findings.", ["≤ 3: low", "4–8: medium", "≥ 9: high"], "ED patients with TIA.", "Vertigo subtracts 3 points.");
TOOL_INFO["cardiac-power-output"] = i("Cardiac power output = MAP × CO / 451.", "Enter MAP and cardiac output.", ["~1 W: normal", "< 0.6 W: severe dysfunction"], "Cardiogenic shock.", "Needs measured cardiac output.");
TOOL_INFO["cart"] = i("Cardiac Arrest Risk Triage score from four vitals.", "Enter RR, HR, DBP and age.", ["≤ 20: low", "> 20: high"], "Ward patients.", "Escalation thresholds vary.");
TOOL_INFO["chads-65"] = i("Canadian algorithm for antithrombotic choice in AF.", "Tick age, CHADS₂ factors and vascular disease.", ["Age ≥ 65 or CHADS₂ factor: OAC", "CAD/PAD only: antiplatelet", "None: no therapy"], "Non-valvular AF.", "Assess bleeding risk separately.");
TOOL_INFO["cpes"] = i("Composite PE Shock score in intermediate-risk PE.", "Tick each finding.", ["0–5: low", "6: high"], "Normotensive intermediate-risk PE.", "Derived in the FLASH registry.");
TOOL_INFO["rpi"] = i("Reticulocyte count corrected for anaemia and maturation.", "Enter reticulocyte %, haematocrit and normal haematocrit.", ["> 3: adequate response", "2–3: borderline", "< 2: hypoproliferative"], "Work-up of anaemia.", "Maturation factor depends on haematocrit.");
TOOL_INFO["crusade"] = i("In-hospital major bleeding risk in NSTEMI.", "Enter labs and vitals, choose sex and tick history.", ["≤ 20: very low", "31–40: moderate", "> 50: very high"], "NSTEMI before antithrombotic choices.", "CrCl by Cockcroft-Gault.");
TOOL_INFO["doac-score"] = i("1-year major bleeding risk on DOAC in AF.", "Choose and tick each item.", ["0–3: very low", "6–7: moderate", "10: very high"], "AF patients on DOAC.", "A high score is not a contraindication.");
TOOL_INFO["duke-ie"] = i("Modified Duke criteria for infective endocarditis.", "Tick pathological, major and minor criteria.", ["Definite: 2 major, 1 major + 3 minor, or 5 minor", "Possible: 1 major + 1 minor, or 3 minor"], "Suspected endocarditis.", "Superseded in part by Duke-ISCVID 2023.");
TOOL_INFO["duke-treadmill"] = i("Duration − 5 × ST deviation − 4 × angina index.", "Enter duration, ST deviation and choose angina.", ["≥ +5: low", "−10 to +4: moderate", "< −10: high"], "Outpatient exercise testing.", "Bruce protocol.");
TOOL_INFO["edacs"] = i("ED Assessment of Chest Pain Score with ECG and troponin.", "Choose age and sex, tick findings.", ["< 16 with normal ECG and troponin: low risk"], "ED chest pain.", "Needs 0 h and 2 h troponin.");
TOOL_INFO["ehmrg"] = i("7-day mortality in ED heart failure.", "Enter vitals and labs; choose potassium; tick findings.", ["≤ −49.1: group 1", "≥ 89.4: group 5b (8.5%)"], "ED acute heart failure.", "Not for dialysis patients.");
TOOL_INFO["framingham-hf"] = i("Framingham major and minor criteria for heart failure.", "Tick each criterion.", ["≥ 2 major, or 1 major + 2 minor: HF"], "Clinical diagnosis of heart failure.", "Minor criteria only if not otherwise explained.");
TOOL_INFO["gillmore-attr"] = i("ATTR-CM stage from NT-proBNP > 3000 and eGFR < 45.", "Enter NT-proBNP and eGFR.", ["I: 69 months", "II: 47 months", "III: 24 months"], "Wild-type or variant ATTR-CM.", "Median survival figures.");
TOOL_INFO["grogan-attr"] = i("Wild-type ATTR-CM stage from NT-proBNP and troponin T.", "Enter NT-proBNP and troponin T.", ["I: 57%", "II: 42%", "III: 18% 4-year survival"], "Wild-type ATTR-CM.", "Troponin T threshold 0.05 ng/mL.");
TOOL_INFO["hcm-risk-scd"] = i("ESC 5-year sudden cardiac death risk in HCM.", "Enter measurements and tick risk factors.", ["< 4%: ICD not indicated", "4–6%: may consider", "≥ 6%: should consider"], "HCM age ≥ 16.", "Not for prior VF/sustained VT.");
TOOL_INFO["hear"] = i("HEART score without troponin.", "Choose history, ECG, age and risk factors.", ["≤ 1: very low risk", "≥ 2: not low risk"], "Low-risk ED chest pain.", "Only with non-ischaemic ECG and no known CAD.");
TOOL_INFO["heart-pathway"] = i("HEART score plus 0 h and 3 h troponin.", "Choose HEART items and tick repeat troponin.", ["HEART ≤ 3 with normal troponins: low risk"], "ED chest pain early discharge.", "Not for known CAD or ischaemic ECG.");
TOOL_INFO["hemorr2hages"] = i("Bleeding risk on warfarin in elderly AF.", "Tick each factor.", ["0–1: low", "2–3: intermediate", "≥ 4: high"], "AF anticoagulation decisions.", "Derived on warfarin.");
TOOL_INFO["he-macs"] = i("History and ECG-only Manchester ACS probability.", "Enter age and sex; tick findings.", ["< 4%: very low", "7–49.9%: moderate", "≥ 50%: high"], "ED chest pain without troponin.", "Use with caution if no biomarkers.");
TOOL_INFO["hope-ecls"] = i("Survival probability after ECLS rewarming in hypothermic arrest.", "Enter age, potassium, CPR time, temperature; tick asphyxia.", ["< 10%: consider withholding", "≥ 10%: proceed to ECLS"], "Accidental hypothermia with cardiac arrest.", "Log2 transforms of potassium and CPR duration.");
TOOL_INFO["interchest"] = i("Unstable CAD as cause of chest pain in primary care.", "Tick each item.", ["≤ 1: low", "≥ 2: not low"], "Primary care chest pain.", "Primary care only.");
TOOL_INFO["killip"] = i("Killip class of heart failure in ACS.", "Choose the class.", ["I: no congestion", "IV: cardiogenic shock"], "Acute MI at presentation.", "Historical mortality figures.");
TOOL_INFO["marburg"] = i("Marburg Heart Score for CAD in primary care chest pain.", "Tick each item.", ["0–2: ~3%", "≥ 3: ~23%"], "Primary care chest pain.", "Primary care only.");
TOOL_INFO["mets-ir"] = i("Metabolic Score for Insulin Resistance.", "Enter glucose, TG, BMI and HDL.", ["≤ 50.39: low risk", "> 50.39: high risk"], "Type 2 diabetes risk.", "Not a diagnostic test.");
TOOL_INFO["mews"] = i("Modified Early Warning Score from vitals and AVPU.", "Choose each vital sign band.", ["< 5: routine", "≥ 5: urgent review"], "Ward deterioration.", "Local versions differ.");
TOOL_INFO["modified-sgarbossa"] = i("Smith-modified Sgarbossa criteria for occlusion MI in LBBB.", "Tick each criterion.", ["Any: positive", "None: negative"], "LBBB or paced rhythm with suspected MI.", "Negative does not exclude MI.");
TOOL_INFO["nrpe"] = i("Predicted 6-hour natriuresis from spot urine after IV loop diuretic.", "Enter eGFR, height, weight and creatinines with urine sodium.", ["≤ 50 mmol: poor", "50–100: suboptimal", "> 100: excellent"], "Acute heart failure diuresis.", "Spot urine 1–2 h after diuretic.");
TOOL_INFO["nyha"] = i("NYHA functional class of heart failure.", "Choose the class.", ["I: no limitation", "IV: symptoms at rest"], "Heart failure symptom burden.", "Use with ACC/AHA stage.");
TOOL_INFO["orbit"] = i("ORBIT bleeding risk in anticoagulated AF.", "Tick each item.", ["0–2: low", "3: medium", "4–7: high"], "AF on anticoagulation.", "Bleeds per 100 patient-years.");
TOOL_INFO["ottawa-hf"] = i("Ottawa Heart Failure Risk Scale for ED patients.", "Tick each item.", ["0: low", "1–2: medium", "≥ 3: high"], "ED heart failure after initial treatment.", "NT-proBNP item is optional.");
TOOL_INFO["pcp-hf"] = i("Pooled Cohort Equations to Prevent Heart Failure.", "Choose sex/race, enter values and tick treatments.", ["10-year incident HF risk %"], "Adults 30–79 without HF.", "Derived in White and Black adults.");
TOOL_INFO["reynolds"] = i("Reynolds 10-year CV risk with hsCRP and family history.", "Choose sex, enter values, tick smoking and family history.", ["< 5%: low", "10–20%: moderate-high", "≥ 20%: high"], "Primary prevention.", "HbA1c only for women with diabetes.");
TOOL_INFO["sampson-ldl"] = i("NIH (Sampson) LDL-C equation.", "Enter the lipid panel in mg/dL.", ["Same LDL bands as Friedewald"], "LDL-C with TG up to 800 mg/dL.", "Shows modified 2025 version too.");
TOOL_INFO["sgarbossa"] = i("Original Sgarbossa criteria for MI in LBBB.", "Tick each criterion.", ["≥ 3: specific for MI", "< 3: does not exclude MI"], "LBBB with suspected MI.", "Low sensitivity.");
TOOL_INFO["shanghai"] = i("Shanghai score for Brugada syndrome.", "Choose the highest item in each group.", ["≥ 3.5: probable/definite", "2–3: possible", "< 2: non-diagnostic"], "Suspected Brugada syndrome.", "An ECG item must apply.");
TOOL_INFO["subtle-anterior-stemi"] = i("4-variable equation for LAD occlusion versus early repolarisation.", "Enter QTc and ECG amplitudes.", ["≥ 18.2: LAD occlusion likely", "< 18.2: early repolarisation"], "≥ 1 mm STE in V2–V4.", "Exclusions apply.");
TOOL_INFO["score2-diabetes"] = i("ESC SCORE2-Diabetes 10-year CVD risk.", "Enter values (HbA1c mmol/mol) and region.", ["< 5%: low", "5–10%: moderate", "10–20%: high", "≥ 20%: very high"], "Type 2 diabetes, age 40–69.", "HbA1c % → mmol/mol: (% − 2.15) × 10.929.");
TOOL_INFO["score2-op"] = i("ESC SCORE2-OP 10-year CVD risk age ≥ 70.", "Enter values and region.", ["< 7.5%: low-moderate", "7.5–15%: high", "≥ 15%: very high"], "Age ≥ 70 without CVD.", "Lipids in mmol/L.");
TOOL_INFO["timi-stemi"] = i("TIMI 30-day mortality score in STEMI.", "Choose age and tick each item.", ["0: 0.8%", "4: 7.3%", "> 8: 35.9%"], "STEMI at presentation.", "Derived in fibrinolysis trials.");
TOOL_INFO["timi-nstemi"] = i("TIMI 14-day risk score in UA/NSTEMI.", "Tick each item.", ["0–1: 4.7%", "≥ 3: early invasive", "6–7: 40.9%"], "UA/NSTEMI.", "Equal weights.");
TOOL_INFO["vancouver-chest-pain"] = i("Stepwise rule for early discharge in chest pain.", "Tick findings in each step.", ["Step 1 any: not low", "Palpation reproduces: low", "Step 3 any: not low"], "ED chest pain.", "Needs 2 h troponin.");
TOOL_INFO["virsta"] = i("VIRSTA score for endocarditis in S. aureus bacteraemia.", "Tick each item.", ["< 3: low risk", "≥ 3: urgent echo"], "S. aureus bacteraemia.", "Echo may be deferred only when low.");
for (const id of ["cockcroft-gault", "map", "cha2ds2-vasc", "qtc", "calcium-correction", "wells-pe", "ascvd-pce", "rcri", "wells-dvt", "maintenance-fluids", "perc", "has-bled", "dasi", "gupta-mica", "charlson", "cha2ds2-va", "ascvd-statin", "pesi", "ischemic-stroke-collection", "duke-iscvid", "4peps", "six-mwd", "aap-hypertension", "arc-hbr", "adhere", "thakar-arf", "age-adjusted-d-dimer", "aub-has2", "ascod", "astral", "atria-bleeding", "atria-stroke", "boston-syncope", "cage", "canadian-syncope", "fick-cardiac-output", "chads2", "cp-sss", "ivt-contraindications", "acep-asymptomatic-bp", "dash-vte", "dapt-score", "egsys", "euromacs-rhf", "euroscore-ii", "garfield-af", "geneva-vte-prophylaxis", "geneva-revised", "go-far", "gwtg-hf", "h2fpef", "hacor", "hestia", "hfa-icos-anthracycline", "hfa-icos-raf-mek", "hfa-icos-her2", "hfa-icos-cml", "hfa-icos-myeloma", "hfa-icos-vegf", "impede-vte", "improve-vte", "improvedd", "itas2010", "isth-dic", "jones-arf", "kawasaki", "lace-index", "lights-criteria", "cholesterol-management", "mehran", "mmrc", "msoar", "newsom", "oesil", "pews", "pascal", "plan-score", "cvd-primary-prevention", "papi", "readmits", "reveal-2", "ribscore", "riete-bleeding", "rope", "rose-syncope", "sf-syncope", "save-ecmo", "scarf", "spesi", "stumbl", "tnk-dosing", "trip-cast", "tisdale-qt", "tpa-dosing", "urine-output", "vexus", "villalta", "vte-bleed", "years-pe"]) TOOL_INFO[`card-${id}`] = TOOL_INFO[id];
TOOL_INFO["card-vaco"] = TOOL_INFO["vaco"];
TOOL_INFO["card-vaco-patients"] = TOOL_INFO["vaco"];

// Gastroenterology
TOOL_INFO["fib-4"] = i("Non-invasive estimate of advanced liver fibrosis from age, AST, ALT and platelets.", "Enter age, AST, ALT and platelet count.", ["< 1.30: low risk (< 2.0 if age ≥ 65)", "1.30–2.67: indeterminate", "> 2.67: high risk"], "MASLD, viral hepatitis and other chronic liver disease.", "Less reliable under age 35.");
TOOL_INFO["homa-ir"] = i("Insulin resistance from fasting insulin and glucose.", "Enter fasting insulin and glucose and pick the glucose unit.", ["< 1.0: optimal", "1.0–1.9: normal", "> 1.9: early insulin resistance", "> 2.9: significant"], "Assessing insulin resistance, e.g. in MASLD.", "Cut-offs vary by population; not a diabetes test.");
TOOL_INFO["meld-combined"] = i("Original MELD, MELD-Na and MELD 3.0 side by side.", "Enter sex, bilirubin, creatinine, INR, sodium and albumin; tick dialysis if applicable.", ["≤ 9: 1.9% 3-month mortality", "20–29: 19.6%", "≥ 40: 71.3%"], "Cirrhosis prognosis and transplant listing.", "Values are bounded before calculation; capped at 40.");
TOOL_INFO["r-factor"] = i("Pattern of liver injury from ALT and ALP relative to their upper limits.", "Enter ALT, ALP and each upper limit of normal.", ["≥ 5: hepatocellular", "2–5: mixed", "≤ 2: cholestatic"], "Suspected drug-induced liver injury.", "Use the first labs at the time of injury.");
TOOL_INFO["glasgow-blatchford"] = i("Pre-endoscopy risk score for upper GI bleeding.", "Enter BUN, haemoglobin, sex and systolic BP; tick the other findings.", ["0–1: very low risk, outpatient", "≥ 2: higher risk of intervention"], "Patients presenting with upper GI bleeding.", "Clinical judgement for unstable patients.");
TOOL_INFO["apri"] = i("AST to platelet ratio index for fibrosis and cirrhosis.", "Enter AST, its upper limit (default 40) and platelets.", ["≤ 0.5: fibrosis unlikely", "> 1.5: significant fibrosis likely", "> 2.0: cirrhosis likely"], "Chronic hepatitis C and other liver disease.", "Values in between are indeterminate.");
TOOL_INFO["saag"] = i("Serum ascites albumin gradient for the cause of ascites.", "Enter serum and ascitic albumin drawn at about the same time.", ["≥ 1.1 g/dL: portal hypertension", "< 1.1 g/dL: no portal hypertension"], "New-onset ascites at diagnostic paracentesis.", "Ascitic protein helps separate cardiac from cirrhotic ascites.");
TOOL_INFO["nafld-fibrosis"] = i("NAFLD fibrosis score from routine clinical and lab values.", "Enter age, BMI, diabetes status, AST, ALT, platelets and albumin.", ["< -1.455: advanced fibrosis excluded", "-1.455 to 0.675: indeterminate", "> 0.675: advanced fibrosis likely"], "Patients with fatty liver disease.", "Different from the NAFLD Activity Score.");
TOOL_INFO["tsat"] = i("Transferrin saturation from serum iron and TIBC.", "Enter serum iron and TIBC in µg/dL.", ["< 20%: iron deficiency likely", "20–45%: normal", "> 45%: possible iron overload"], "Iron deficiency and haemochromatosis work-up.", "Interpret with ferritin.");
TOOL_INFO["bicarbonate-deficit"] = i("Total body bicarbonate deficit.", "Enter weight, measured HCO₃ and target HCO₃ (default 24).", ["Result in mEq", "Give about half over 3–4 h"], "Severe metabolic acidosis when bicarbonate is considered.", "An underestimate in severe acidosis.");
TOOL_INFO["ranson"] = i("Ranson's criteria at admission and 48 h for pancreatitis mortality.", "Pick the aetiology and tick each criterion met.", ["0–2: 0–3%", "3–4: ~15%", "5–6: ~40%", "≥ 7: ~100%"], "Acute pancreatitis.", "The full score needs 48 h of data.");
TOOL_INFO["aims65"] = i("Five-item in-hospital mortality score for upper GI bleeding.", "Tick each factor present.", ["0: 0.3%", "2: 5.3%", "5: 24.5%"], "Upper GI bleeding.", "≥ 2 is high risk.");
TOOL_INFO["albi"] = i("Albumin-bilirubin grade of liver function.", "Enter bilirubin (µmol/L) and albumin (g/L).", ["Grade 1: ≤ -2.60", "Grade 2: -2.60 to -1.39", "Grade 3: > -1.39"], "Hepatocellular carcinoma prognosis and treatment selection.", "An objective alternative to Child-Pugh.");
TOOL_INFO["bristol-stool"] = i("Seven-type stool form scale.", "Choose the stool type.", ["1–2: constipation", "3–4: normal", "5–7: loose / diarrhoea"], "Bowel habit assessment and IBS subtyping.", "Describes form, not frequency.");
TOOL_INFO["cdai"] = i("Crohn's Disease Activity Index from a 7-day diary, exam and labs.", "Enter the diary sums, complications, mass, haematocrit and weights.", ["< 150: remission", "150–219: mild", "220–450: moderate", "> 450: severe"], "Crohn's disease activity, mainly in trials.", "Needs a 7-day patient diary.");
TOOL_INFO["egus"] = i("Edinburgh score for malignancy risk in a gastric ulcer.", "Choose age, ulcer size and location.", ["0–2: low risk", "≥ 3: high risk; repeat endoscopy"], "Gastric ulcer at endoscopy.", "Red flags or suspicious appearance override the score.");
TOOL_INFO["erefs"] = i("Endoscopic reference score for eosinophilic oesophagitis.", "Choose each endoscopic feature.", ["≥ 2: supports EoE in adults", "Higher: more activity"], "Endoscopy for suspected or known EoE.", "Biopsy is still required.");
TOOL_INFO["fatty-liver-index"] = i("Fatty Liver Index from triglycerides, BMI, GGT and waist.", "Enter the four values.", ["< 30: ruled out", "30–59: indeterminate", "≥ 60: ruled in"], "Screening for hepatic steatosis.", "Does not stage fibrosis.");
TOOL_INFO["fni"] = i("Fibrotic NASH Index from AST, HbA1c and HDL.", "Enter AST, HbA1c and HDL.", ["≤ 0.10: rule out", "0.11–0.32: indeterminate", "≥ 0.33: rule in"], "Screening for fibrotic NASH.", "Refer rule-in results to hepatology.");
TOOL_INFO["hbi"] = i("Harvey-Bradshaw Index for Crohn's disease activity.", "Score the previous day's well-being, pain, stools, mass and complications.", ["< 5: remission", "5–7: mild", "8–16: moderate", "> 16: severe"], "Crohn's disease follow-up.", "A fall of ≥ 3 is a response.");
TOOL_INFO["kruis"] = i("Kruis score for diagnosing IBS.", "Tick symptoms and red-flag findings.", ["≥ 44: IBS diagnosed", "< 44: evaluate further"], "Suspected irritable bowel syndrome.", "Red flags subtract points.");
TOOL_INFO["la-esophagitis"] = i("Los Angeles classification of erosive oesophagitis.", "Choose the worst endoscopic finding.", ["Grade A: not conclusive", "Grades B–D: conclusive for GERD"], "Endoscopy for reflux symptoms.", "Grade C/D needs repeat endoscopy after PPI.");
TOOL_INFO["manning"] = i("Manning criteria for IBS.", "Tick each symptom present.", ["≥ 3: IBS likely", "< 3: less likely"], "Suspected irritable bowel syndrome.", "Exclude alarm features first.");
TOOL_INFO["montreal-ibd"] = i("Montreal phenotype classification of Crohn's disease and UC.", "Pick the disease, then its age, location, behaviour or extent and severity.", ["CD: A L B (+p)", "UC: E S"], "Recording IBD phenotype.", "Behaviour can change over time.");
TOOL_INFO["myxedema-coma"] = i("Popoveniuc diagnostic score for myxoedema coma.", "Choose each item and tick cardiovascular findings.", ["< 25: unlikely", "25–59: suggestive", "≥ 60: highly suggestive"], "Suspected severe hypothyroidism.", "Not externally validated.");
TOOL_INFO["nutric"] = i("NUTRIC score for nutrition risk in the ICU.", "Choose age, APACHE II, SOFA, comorbidities, days to ICU and IL-6.", ["With IL-6: ≥ 6 high", "Without IL-6: ≥ 5 high"], "Critically ill patients.", "Modified NUTRIC is used when IL-6 is unavailable.");
TOOL_INFO["nrs-2002"] = i("Nutrition Risk Screening 2002 for hospital inpatients.", "Answer step 1; if any yes, score step 2.", ["< 3: rescreen weekly", "≥ 3: at nutritional risk"], "Adult inpatients on admission.", "Rescreen weekly.");
TOOL_INFO["parc"] = i("Pediatric Appendicitis Risk Calculator.", "Pick setting, sex, pain duration; enter age and WBC; tick the exam findings.", ["< 15%: very low / low", "15–74%: intermediate", "≥ 75%: high-intermediate / high"], "Children 5–18 with suspected appendicitis.", "Uses an estimated ANC when labs are missing.");
TOOL_INFO["simplified-aih"] = i("Simplified diagnostic score for autoimmune hepatitis.", "Choose autoantibodies, IgG, histology and viral status.", ["≥ 7: definite", "6: probable", "< 6: unlikely"], "Suspected autoimmune hepatitis.", "Needs liver histology.");
TOOL_INFO["ses-cd"] = i("Simple Endoscopic Score for Crohn's disease across five segments.", "Score ulcers, ulcerated and affected surface and narrowing in each segment.", ["0–2: inactive", "3–6: mild", "7–15: moderate", "≥ 16: severe"], "Ileocolonoscopy in Crohn's disease.", "Response is often a ≥ 50% drop from baseline.");
TOOL_INFO["safe-score"] = i("Steatosis-Associated Fibrosis Estimator for significant fibrosis.", "Enter age, BMI, diabetes, AST, ALT, globulin and platelets.", ["< 0: low", "0–99: intermediate", "≥ 100: high"], "MASLD in primary care.", "BMI above 40 is counted as 40.");
TOOL_INFO["stool-osmotic-gap"] = i("Stool osmotic gap from stool sodium and potassium.", "Enter stool sodium and potassium; measured osmolality is optional.", ["< 50: secretory", "50–100: indeterminate", "> 100: osmotic"], "Chronic diarrhoea work-up.", "Measured osmolality < 250 suggests dilution.");
TOOL_INFO["travis"] = i("Travis (Oxford) criteria on day 3 of IV steroids.", "Enter stool frequency and CRP.", ["Positive: ~85% colectomy risk", "Negative: lower risk"], "Acute severe ulcerative colitis.", "Use on day 3 of IV steroids.");
TOOL_INFO["truelove-witts"] = i("Truelove and Witts severity of ulcerative colitis.", "Enter bloody stools, temperature, heart rate, haemoglobin and ESR.", ["Mild", "Moderate", "Severe: admit"], "UC flare assessment.", "Severe disease needs admission.");
TOOL_INFO["uceis"] = i("Ulcerative Colitis Endoscopic Index of Severity.", "Score the worst area for vascular pattern, bleeding and erosions.", ["0–1: remission", "2–4: mild", "5–6: moderate", "7–8: severe"], "Endoscopy in ulcerative colitis.", "Score the most severely affected area.");
TOOL_INFO["wexner"] = i("Wexner (Cleveland Clinic) faecal incontinence score.", "Choose the frequency for each item.", ["0: perfect continence", "1–8: mild", "9–14: moderate", "15–20: severe"], "Faecal incontinence assessment and follow-up.", "Bands are conventional, not from the original paper.");
TOOL_INFO["aclf-acg"] = i("ACG guideline summary: Acute-on-Chronic Liver Failure.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for acute-on-Chronic Liver Failure.", "A summary, not a score.");
TOOL_INFO["alcoholic-liver-disease-acg"] = i("ACG guideline summary: Alcoholic Liver Disease.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for alcoholic Liver Disease.", "A summary, not a score.");
TOOL_INFO["chronic-pancreatitis-acg"] = i("ACG guideline summary: Chronic Pancreatitis.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for chronic Pancreatitis.", "A summary, not a score.");
TOOL_INFO["uc-moderate-severe-aga"] = i("AGA guideline summary: Clinical Practice Guideline on Pharmacological Management of Moderate-to-Severe Ulcerative Colitis.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for clinical Practice Guideline on Pharmacological Management of Moderate-to-Severe Ulcerative Colitis.", "A summary, not a score.");
TOOL_INFO["esophageal-physiologic-testing-acg"] = i("ACG guideline summary: Clinical Use of Esophageal Physiologic Testing.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for clinical Use of Esophageal Physiologic Testing.", "A summary, not a score.");
TOOL_INFO["colorectal-cancer-screening-acg"] = i("ACG guideline summary: Colorectal Cancer Screening.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for colorectal Cancer Screening.", "A summary, not a score.");
TOOL_INFO["barretts-esophagus-acg"] = i("ACG guideline summary: Diagnosis and Management of Barrett’s Esophagus.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for barrett’s Esophagus.", "A summary, not a score.");
TOOL_INFO["celiac-disease-acg"] = i("ACG guideline summary: Diagnosis and Management of Celiac Disease.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for celiac Disease.", "A summary, not a score.");
TOOL_INFO["eoe-acg"] = i("ACG guideline summary: Diagnosis and Management of Eosinophilic Esophagitis (EoE).", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for eosinophilic Esophagitis (EoE).", "A summary, not a score.");
TOOL_INFO["gerd-acg"] = i("ACG guideline summary: Diagnosis and Management of Gastroesophageal Reflux Disease.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for gastroesophageal Reflux Disease.", "A summary, not a score.");
TOOL_INFO["dili-acg"] = i("ACG guideline summary: Diagnosis and Management of Idiosyncratic Drug-Induced Liver Injury.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for idiosyncratic Drug-Induced Liver Injury.", "A summary, not a score.");
TOOL_INFO["pancreatic-cysts-acg"] = i("ACG guideline summary: Diagnosis and Management of Pancreatic Cysts.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for pancreatic Cysts.", "A summary, not a score.");
TOOL_INFO["acute-diarrhea-acg"] = i("ACG guideline summary: Diagnosis, Treatment, and Prevention of Acute Diarrheal Infections in Adults.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for acute Diarrheal Infections in Adults.", "A summary, not a score.");
TOOL_INFO["disorders-hepatic-mesenteric-acg"] = i("ACG guideline summary: Disorders of the Hepatic and Mesenteric Circulation.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for disorders of the Hepatic and Mesenteric Circulation.", "A summary, not a score.");
TOOL_INFO["colon-ischemia-acg"] = i("ACG guideline summary: Epidemiology, Risk Factors, Patterns of Presentation, Diagnosis, and Management of Colon Ischemia (CI).", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for epidemiology, Risk Factors, Patterns of Presentation, Diagnosis, and Management of Colon Ischemia (CI).", "A summary, not a score.");
TOOL_INFO["abnormal-liver-chemistries-acg"] = i("ACG guideline summary: Evaluation of Abnormal Liver Chemistries.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for evaluation of Abnormal Liver Chemistries.", "A summary, not a score.");
TOOL_INFO["gastrointestinal-iron-deficiency-aga"] = i("AGA guideline summary: Gastrointestinal Evaluation of Iron Deficiency Anemia.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for gastrointestinal Evaluation of Iron Deficiency Anemia.", "A summary, not a score.");
TOOL_INFO["genetic-testing-hereditary-acg"] = i("ACG guideline summary: Genetic Testing and Management of Hereditary Gastrointestinal Cancer Syndromes.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for genetic Testing and Management of Hereditary Gastrointestinal Cancer Syndromes.", "A summary, not a score.");
TOOL_INFO["c-difficile-acg"] = i("ACG guideline summary: Guidelines for Diagnosis, Treatment, and Prevention of Clostridium difficile Infections.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for clostridium difficile Infections.", "A summary, not a score.");
TOOL_INFO["hereditary-hemochromatosis-acg"] = i("ACG guideline summary: Hereditary Hemochromatosis.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for hereditary Hemochromatosis.", "A summary, not a score.");
TOOL_INFO["acute-pancreatitis-initial-aga"] = i("AGA guideline summary: Initial Management of Acute Pancreatitis.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for acute Pancreatitis.", "A summary, not a score.");
TOOL_INFO["laboratory-functional-diarrhea-aga"] = i("AGA guideline summary: Laboratory Evaluation of Functional Diarrhea and Diarrhea-Predominant IBS in Adults (IBS-D).", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for laboratory Evaluation of Functional Diarrhea and Diarrhea-Predominant IBS in Adults (IBS-D).", "A summary, not a score.");
TOOL_INFO["diverticulitis-aga"] = i("AGA guideline summary: Management of Acute Diverticulitis.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for acute Diverticulitis.", "A summary, not a score.");
TOOL_INFO["anticoagulants-gi-bleed-acg-cag"] = i("ACG-CAG guideline summary: Management of Anticoagulants and Antiplatelets During Acute Gastrointestinal Bleeding and the Periendoscopic Period.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for anticoagulants and Antiplatelets During Acute Gastrointestinal Bleeding and the Periendoscopic Period.", "A summary, not a score.");
TOOL_INFO["crohns-disease-acg"] = i("ACG guideline summary: Management of Crohn’s Disease in Adults.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for crohn’s Disease in Adults.", "A summary, not a score.");
TOOL_INFO["gastroparesis-acg"] = i("ACG guideline summary: Management of Gastroparesis.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for gastroparesis.", "A summary, not a score.");
TOOL_INFO["irritable-bowel-syndrome-acg"] = i("ACG guideline summary: Management of Irritable Bowel Syndrome.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for irritable Bowel Syndrome.", "A summary, not a score.");
TOOL_INFO["microscopic-colitis-aga"] = i("AGA guideline summary: Medical Management of Microscopic Colitis.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for microscopic Colitis.", "A summary, not a score.");
TOOL_INFO["nutrition-therapy-hospitalized-acg"] = i("ACG guideline summary: Nutrition Therapy in the Adult Hospitalized Patient.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for nutrition Therapy in the Adult Hospitalized Patient.", "A summary, not a score.");
TOOL_INFO["ibs-c-pharmacologic-aga"] = i("AGA guideline summary: Pharmacological Management of Irritable Bowel Syndrome With Constipation (IBS-C).", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for pharmacological Management of Irritable Bowel Syndrome With Constipation (IBS-C).", "A summary, not a score.");
TOOL_INFO["ibs-d-pharmacologic-aga"] = i("AGA guideline summary: Pharmacological Management of Irritable Bowel Syndrome With Diarrhea (IBS-D).", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for pharmacological Management of Irritable Bowel Syndrome With Diarrhea (IBS-D).", "A summary, not a score.");
TOOL_INFO["prevention-hepatitis-b-aga"] = i("AGA guideline summary: Prevention and Treatment of Hepatitis B Virus Reactivation (HBVr) in At-Risk Individuals.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for prevention and Treatment of Hepatitis B Virus Reactivation (HBVr) in At-Risk Individuals.", "A summary, not a score.");
TOOL_INFO["ibd-preventive-care-acg"] = i("ACG guideline summary: Preventive Care in Inflammatory Bowel Disease.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for preventive Care in Inflammatory Bowel Disease.", "A summary, not a score.");
TOOL_INFO["primary-sclerosing-cholangitis-acg"] = i("ACG guideline summary: Primary Sclerosing Cholangitis.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for primary Sclerosing Cholangitis.", "A summary, not a score.");
TOOL_INFO["sibo-acg"] = i("ACG guideline summary: Small Intestinal Bacterial Overgrowth.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for small Intestinal Bacterial Overgrowth.", "A summary, not a score.");
TOOL_INFO["focal-liver-lesions-acg"] = i("ACG guideline summary: The Diagnosis and Management of Focal Liver Lesions.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for focal Liver Lesions.", "A summary, not a score.");
TOOL_INFO["helicobacter-pylori-infection-acg"] = i("ACG guideline summary: Treatment of Helicobacter pylori Infection.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for helicobacter pylori Infection.", "A summary, not a score.");
TOOL_INFO["hcc-treatment-aasld"] = i("AASLD guideline summary: Treatment of Hepatocellular Carcinoma.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for hepatocellular Carcinoma.", "A summary, not a score.");
TOOL_INFO["ulcerative-colitis-acg"] = i("ACG guideline summary: Ulcerative Colitis in Adults.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for ulcerative Colitis in Adults.", "A summary, not a score.");
TOOL_INFO["barretts-esophagus-update-acg"] = i("ACG guideline summary: Updated Diagnosis and Management of Barrett’s Esophagus.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for barrett’s Esophagus.", "A summary, not a score.");
TOOL_INFO["upper-gi-ulcer-bleeding-acg"] = i("ACG guideline summary: Upper Gastrointestinal and Ulcer Bleeding.", "Review the recommendations that match the patient.", ["Decision support only", "Strength of evidence as given in the guideline"], "Patients being assessed for upper Gastrointestinal and Ulcer Bleeding.", "A summary, not a score.");
TOOL_INFO["rome-ii-irritable-bowel-syndrome"] = i("Rome II diagnostic criteria for Irritable Bowel Syndrome (IBS).", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected irritable bowel syndrome (IBS).", "Exclude alarm features first.");
TOOL_INFO["rome-iii-irritable-bowel-syndrome"] = i("Rome III diagnostic criteria for Irritable Bowel Syndrome (IBS).", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected irritable bowel syndrome (IBS).", "Exclude alarm features first.");
TOOL_INFO["rome-iv-functional-heartburn"] = i("Rome IV diagnostic criteria for Functional Heartburn.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected functional heartburn.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-belching-disorders"] = i("Rome IV diagnostic criteria for Belching Disorders.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected belching disorders.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-biliary-pain"] = i("Rome IV diagnostic criteria for Biliary Pain.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected biliary pain.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-cannabinoid-hyperemesis-syndrome"] = i("Rome IV diagnostic criteria for Cannabinoid Hyperemesis Syndrome (CHS).", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected cannabinoid hyperemesis syndrome (CHS).", "Exclude alarm features first.");
TOOL_INFO["rome-iv-centrally-mediated-abdominal"] = i("Rome IV diagnostic criteria for Centrally Mediated Abdominal Pain Syndrome (CAPS).", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected centrally mediated abdominal pain syndrome (CAPS).", "Exclude alarm features first.");
TOOL_INFO["rome-iv-child-abdominal-migraine"] = i("Rome IV diagnostic criteria for Child Abdominal Migraine.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected child abdominal migraine.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-child-aerophagia"] = i("Rome IV diagnostic criteria for Child Aerophagia.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected child aerophagia.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-child-cyclic-vomiting"] = i("Rome IV diagnostic criteria for Child Cyclic Vomiting Syndrome.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected child cyclic vomiting syndrome.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-child-functional-abdominal"] = i("Rome IV diagnostic criteria for Child Functional Abdominal Pain.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected child functional abdominal pain.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-child-functional-constipation"] = i("Rome IV diagnostic criteria for Child Functional Constipation.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected child functional constipation.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-child-functional-dyspepsia"] = i("Rome IV diagnostic criteria for Child Functional Dyspepsia.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected child functional dyspepsia.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-child-functional-nausea"] = i("Rome IV diagnostic criteria for Child Functional Nausea and Vomiting.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected child functional nausea and vomiting.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-child-irritable-bowel"] = i("Rome IV diagnostic criteria for Child Irritable Bowel Syndrome (IBS).", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected child irritable bowel syndrome (IBS).", "Exclude alarm features first.");
TOOL_INFO["rome-iv-child-non-retentive"] = i("Rome IV diagnostic criteria for Child Non-retentive Fecal Incontinence.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected child non-retentive fecal incontinence.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-child-rumination-syndrome"] = i("Rome IV diagnostic criteria for Child Rumination Syndrome.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected child rumination syndrome.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-chronic-nausea-vomiting"] = i("Rome IV diagnostic criteria for Chronic Nausea Vomiting Syndrome (CNVS).", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected chronic nausea vomiting syndrome (CNVS).", "Exclude alarm features first.");
TOOL_INFO["rome-iv-cyclic-vomiting-syndrome"] = i("Rome IV diagnostic criteria for Cyclic Vomiting Syndrome.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected cyclic vomiting syndrome.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-fecal-incontinence"] = i("Rome IV diagnostic criteria for Fecal Incontinence.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected fecal incontinence.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-functional-abdominal-bloating"] = i("Rome IV diagnostic criteria for Functional Abdominal Bloating/Distension.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected functional abdominal bloating/distension.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-functional-anorectal-pain"] = i("Rome IV diagnostic criteria for Functional Anorectal Pain.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected functional anorectal pain.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-functional-biliary-sphincter"] = i("Rome IV diagnostic criteria for Functional Biliary Sphincter of Oddi Disorder (SOD).", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected functional biliary sphincter of oddi disorder (SOD).", "Exclude alarm features first.");
TOOL_INFO["rome-iv-functional-chest-pain"] = i("Rome IV diagnostic criteria for Functional Chest Pain.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected functional chest pain.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-functional-constipation"] = i("Rome IV diagnostic criteria for Functional Constipation.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected functional constipation.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-functional-defecation-disorders"] = i("Rome IV diagnostic criteria for Functional Defecation Disorders.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected functional defecation disorders.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-functional-diarrhea"] = i("Rome IV diagnostic criteria for Functional Diarrhea.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected functional diarrhea.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-functional-dyspepsia"] = i("Rome IV diagnostic criteria for Functional Dyspepsia.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected functional dyspepsia.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-functional-dysphagia"] = i("Rome IV diagnostic criteria for Functional Dysphagia.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected functional dysphagia.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-functional-gallbladder-disorder"] = i("Rome IV diagnostic criteria for Functional Gallbladder Disorder.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected functional gallbladder disorder.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-functional-pancreatic-sphincter"] = i("Rome IV diagnostic criteria for Functional Pancreatic Sphincter of Oddi Disorder (SOD).", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected functional pancreatic sphincter of oddi disorder (SOD).", "Exclude alarm features first.");
TOOL_INFO["rome-iv-globus"] = i("Rome IV diagnostic criteria for Globus.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected globus.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-infant-colic"] = i("Rome IV diagnostic criteria for Infant Colic.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected infant colic.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-infant-dyschezia"] = i("Rome IV diagnostic criteria for Infant Dyschezia.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected infant dyschezia.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-infant-functional-constipation"] = i("Rome IV diagnostic criteria for Infant Functional Constipation.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected infant functional constipation.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-infant-functional-diarrhea"] = i("Rome IV diagnostic criteria for Infant Functional Diarrhea.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected infant functional diarrhea.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-infant-regurgitation"] = i("Rome IV diagnostic criteria for Infant Regurgitation.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected infant regurgitation.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-narcotic-bowel-syndrome"] = i("Rome IV diagnostic criteria for Narcotic Bowel Syndrome.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected narcotic bowel syndrome.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-opioid-induced-constipation"] = i("Rome IV diagnostic criteria for Opioid-Induced Constipation.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected opioid-induced constipation.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-proctalgia-fugax"] = i("Rome IV diagnostic criteria for Proctalgia Fugax.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected proctalgia fugax.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-reflux-hypersensitivity"] = i("Rome IV diagnostic criteria for Reflux Hypersensitivity.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected reflux hypersensitivity.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-rumination-syndrome"] = i("Rome IV diagnostic criteria for Rumination Syndrome.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected rumination syndrome.", "Exclude alarm features first.");
TOOL_INFO["rome-iv-unspecified-functional-bowel"] = i("Rome IV diagnostic criteria for Unspecified Functional Bowel Disorder.", "Tick each criterion that applies.", ["Met: criteria fulfilled", "Not met: consider other diagnoses"], "Suspected unspecified functional bowel disorder.", "Exclude alarm features first.");
for (const id of ["cockcroft-gault", "child-pugh", "steroid-conversion", "meld-na-optn", "meld-na", "maddrey", "rpi", "abg-analyzer", "meld", "oakland", "tg18-cholangitis", "bisap", "lille", "abic", "acetaminophen-nac", "body-fluid-balance", "boston-syncope", "cage", "dhaka", "achalasia-acg", "small-bowel-bleeding", "dsm5-bed", "colon-oxaliplatin-duration", "evendo", "figo-ovarian", "fong-crs", "forrest", "gahs", "gps", "glasgow-imrie", "gi-gpa", "haps", "esmo-hereditary-crc", "hfa-icos-vegf", "irae-colitis", "i-see", "katz-adl", "kings-college", "acg-liver-pregnancy", "malt-ipi", "acute-pancreatitis-acg", "dyspepsia-management", "lgib-acg", "mayo-uc", "mgps", "nafld-activity", "nirudak", "os-mrs", "fistula-risk", "pcdai", "pucai", "peld", "pancreatic-curable", "prague-cm", "aih-score", "ripasa", "rockall", "rockall-pre", "rome-iv-ibs", "tg18-cholecystitis", "ukeld", "urine-anion-gap", "west-haven", "irae-hepatitis"]) TOOL_INFO[`gi-${id}`] = TOOL_INFO[id];

// Hematology and Oncology
TOOL_INFO["ganzoni"] = i("Total IV iron needed to correct haemoglobin and replete stores.", "Enter weight, target and actual haemoglobin; iron stores default to 500 mg (15 mg/kg under 35 kg).", ["Deficit = weight × (target − actual Hb) × 2.4 + stores"], "Planning IV iron replacement.", "Split into doses per the product's maximum single dose.");
TOOL_INFO["4ts-hit"] = i("Pre-test probability of heparin-induced thrombocytopenia from four clinical features.", "Pick one option in each of the four categories.", ["0–3: low", "4–5: intermediate", "6–8: high"], "Suspected HIT during heparin therapy.", "Low score has high NPV; intermediate/high needs lab testing.");
TOOL_INFO["plasmic"] = i("Predicts severe ADAMTS13 deficiency in suspected thrombotic microangiopathy.", "Tick each criterion that applies.", ["0–4: low", "5: intermediate", "6–7: high"], "Suspected TTP before ADAMTS13 results.", "Validated in adults.");
TOOL_INFO["mascc"] = i("Identifies low-risk febrile neutropenia suitable for outpatient care.", "Pick burden of illness and tick the favourable features.", ["≥ 21: low risk", "< 21: high risk"], "Febrile neutropenia after chemotherapy.", "Clinical judgement still applies.");
TOOL_INFO["ipss-r"] = i("Revised prognostic score for myelodysplastic syndrome.", "Pick cytogenetics, marrow blasts, haemoglobin, platelets and ANC.", ["≤ 1.5 very low", "> 3–4.5 intermediate", "> 6 very high"], "Newly diagnosed MDS.", "Based on untreated patients; IPSS-M adds molecular data.");
TOOL_INFO["r-iss"] = i("Revised myeloma staging combining ISS, high-risk cytogenetics and LDH.", "Enter β2-microglobulin and albumin; tick high-risk cytogenetics and high LDH.", ["Stage I: 5-year OS ~82%", "Stage II: ~62%", "Stage III: ~40%"], "Newly diagnosed multiple myeloma.", "Prognostic only.");
for (const [id, to] of [["cockcroft-gault", "cockcroft-gault"], ["bmi-bsa", "bmi-bsa"], ["calcium-correction", "calcium-correction"], ["wells-pe", "wells-pe"], ["wells-dvt", "wells-dvt"], ["perc", "perc"], ["steroid-conversion", "steroid-conversion"], ["has-bled", "has-bled"], ["dasi", "dasi"], ["charlson", "charlson"], ["glasgow-blatchford", "glasgow-blatchford"], ["pesi", "pesi"], ["lights-criteria", "lights-criteria"], ["anc", "anc"], ["pack-years", "pack-years"], ["rpi", "rpi"], ["hscore", "hscore"], ["mentzer", "mentzer"], ["prostate-volume-psad", "prostate-volume-psad"], ["geneva-revised", "geneva-revised"], ["isth-dic", "isth-dic"], ["spesi", "spesi"], ["mayo-spn", "mayo-spn"], ["prostate-cancer-roach", "prostate-cancer-roach"], ["leibovich-2018", "leibovich-2018"], ["abc-transfusion", "abc-transfusion"], ["alc", "alc"], ["arc-hbr", "arc-hbr"], ["asco-endocrine-hr", "asco-endocrine-hr"], ["nsclc-adjuvant", "nsclc-adjuvant"], ["albi", "albi"], ["ipss-aua-si", "ipss-aua-si"], ["bclc", "bclc"], ["basal-energy", "basal-energy"], ["blood-volume", "blood-volume"], ["brain-met-velocity", "brain-met-velocity"], ["carg-tt", "carg-tt"], ["cns-ipi", "cns-ipi"], ["asco-her2-negative", "asco-her2-negative"], ["crash", "crash"], ["c-diva", "c-diva"], ["cci-platelets", "cci-platelets"], ["crusade", "crusade"], ["cryo-fibrinogen", "cryo-fibrinogen"], ["crs-grading", "crs-grading"], ["damico-risk", "damico-risk"], ["dash-vte", "dash-vte"], ["la-nsclc-rt", "la-nsclc-rt"], ["dipss", "dipss"], ["dli-volume", "dli-volume"], ["colon-oxaliplatin-duration", "colon-oxaliplatin-duration"], ["delta-p", "delta-p"], ["ecog-ps", "ecog-ps"], ["esas-r", "esas-r"], ["figo-ovarian", "figo-ovarian"], ["fleischner", "fleischner"], ["fong-crs", "fong-crs"], ["vaco", "vaco-patients"], ["fuhrman-grade", "fuhrman-grade"], ["g8-geriatric", "g8-geriatric"], ["garfield-af", "garfield-af"], ["gastrointestinal-iron-deficiency-aga", "gastrointestinal-iron-deficiency-aga"], ["gipss", "gipss"], ["gps", "gps"], ["gleason-isup", "gleason-isup"], ["gi-gpa", "gi-gpa"], ["hat-score", "hat-score"], ["hemorr2hages", "hemorr2hages"], ["esmo-hereditary-crc", "esmo-hereditary-crc"], ["hestia", "hestia"], ["hfa-icos-anthracycline", "hfa-icos-anthracycline"], ["hfa-icos-raf-mek", "hfa-icos-raf-mek"], ["hfa-icos-her2", "hfa-icos-her2"], ["hfa-icos-cml", "hfa-icos-cml"], ["hfa-icos-myeloma", "hfa-icos-myeloma"], ["hfa-icos-vegf", "hfa-icos-vegf"], ["imdc-heng", "imdc-heng"], ["ice-score", "ice-score"], ["icans", "icans"], ["irae-colitis", "irae-colitis"], ["improve-bleeding", "improve-bleeding"], ["acute-leukemia-workup", "acute-leukemia-workup"], ["icc-pmf", "icc-pmf"], ["iota-simple", "iota-simple"], ["ipi-dlbcl", "ipi-dlbcl"], ["iut-volume", "iut-volume"], ["isth-bat", "isth-bat"], ["karnofsky", "karnofsky"], ["khorana", "khorana"], ["laboratory-functional-diarrhea-aga", "laboratory-functional-diarrhea-aga"], ["lansky", "lansky"], ["lent", "lent"], ["malt-ipi", "malt-ipi"], ["diverticulitis-aga", "diverticulitis-aga"], ["small-renal-masses", "small-renal-masses"], ["manchester-sclc", "manchester-sclc"], ["rhig-dose", "rhig-dose"], ["aua-renal-mass", "aua-renal-mass"], ["aua-localized-prostate", "aua-localized-prostate"], ["aua-mibc", "aua-mibc"], ["mekhail-motzer", "mekhail-motzer"], ["mskcc-motzer", "mskcc-motzer"], ["milan", "milan"], ["mirels", "mirels"], ["mgps", "mgps"], ["mrecist", "mrecist"], ["mm-diagnostic", "mm-diagnostic"], ["mm-response", "mm-response"], ["eau-mibc-metastatic", "eau-mibc-metastatic"], ["mars", "mars"], ["mipss70", "mipss70"], ["mysec-pm", "mysec-pm"], ["nccn-ipi", "nccn-ipi"], ["sgo-neoadjuvant-ovarian", "sgo-neoadjuvant-ovarian"], ["neonatal-partial-exchange", "neonatal-partial-exchange"], ["fistula-risk", "fistula-risk"], ["peld", "peld"], ["pbsc-collection", "pbsc-collection"], ["ibs-c-pharmacologic-aga", "ibs-c-pharmacologic-aga"], ["ibs-d-pharmacologic-aga", "ibs-d-pharmacologic-aga"], ["plasma-dose", "plasma-dose"], ["astro-endometrial", "astro-endometrial"], ["pancreatic-curable", "pancreatic-curable"], ["prognostic-index-crp-wbc", "prognostic-index-crp-wbc"], ["psa-doubling-time", "psa-doubling-time"], ["rbc-units-screen", "rbc-units-screen"], ["rebound-bilirubin", "rebound-bilirubin"], ["renal-nephrometry", "renal-nephrometry"], ["riete-bleeding", "riete-bleeding"], ["rmi-ovarian", "rmi-ovarian"], ["myeloma-bone-agents", "myeloma-bone-agents"], ["scorma", "scorma"], ["acp-breast-screening", "acp-breast-screening"], ["slnb-melanoma", "slnb-melanoma"], ["scorten", "scorten"], ["sickle-rbc-exchange", "sickle-rbc-exchange"], ["sokal", "sokal"], ["sins", "sins"], ["ssign", "ssign"], ["sbrt-early-nsclc", "sbrt-early-nsclc"], ["tash", "tash"], ["plasmapheresis", "plasmapheresis"], ["tsat", "tsat"], ["hcc-treatment-aasld", "hcc-treatment-aasld"], ["mesothelioma-treatment", "mesothelioma-treatment"], ["myeloma-treatment", "myeloma-treatment"], ["myeloma-treatment", "myeloma-treatment-living"], ["sclc-treatment", "sclc-treatment"], ["uiss", "uiss"], ["ucsf-capra", "ucsf-capra"], ["vaco", "vaco"], ["villalta", "villalta"], ["vte-bleed", "vte-bleed"], ["who-pv", "who-pv"]]) if (TOOL_INFO[id]) TOOL_INFO[`heme-${to}`] = TOOL_INFO[id];

// Rheumatology
TOOL_INFO["asas-axial-spa"] = i("ASAS classification of axial spondyloarthritis through an imaging arm or a clinical (HLA-B27) arm.", "Confirm the entry criterion, then tick imaging, HLA-B27 and the SpA features present.", ["Imaging arm: sacroiliitis + ≥ 1 SpA feature", "Clinical arm: HLA-B27 + ≥ 2 other SpA features"], "Chronic back pain starting before age 45.", "Classification criteria, not a diagnostic test.");
TOOL_INFO["asas-peripheral-spa"] = i("ASAS classification of peripheral spondyloarthritis.", "Pick the entry feature, then tick group A and group B features.", ["≥ 1 group A feature, or", "≥ 2 group B features"], "Peripheral arthritis, enthesitis or dactylitis without axial entry criteria.", "Classification criteria, not a diagnostic test.");
for (const [id, to] of [["steroid-conversion", "steroid-conversion"], ["hscore", "hscore"], ["sledai-2k", "sledai-2k"], ["das28-crp", "das28-crp"], ["das28-esr", "das28-esr"], ["berg-balance", "berg-balance"], ["acr-eular-ra", "acr-eular-ra"], ["six-mwd", "six-mwd"], ["cdai-ra", "cdai-ra"], ["hydroxychloroquine-dose", "hydroxychloroquine-dose"], ["age-adjusted-esr-crp", "age-adjusted-esr-crp"], ["asdas-crp", "asdas-crp"], ["slicc-2012", "slicc-2012"], ["acr-eular-gout", "acr-eular-gout"], ["simplified-aih", "simplified-aih"], ["jones-arf", "jones-arf"], ["acute-gout-rule", "acute-gout-rule"], ["sdai-ra", "sdai-ra"], ["cts-6", "cts-6"], ["caspar", "caspar"], ["pmr-acr-eular", "pmr-acr-eular"], ["sjogren-acr-eular", "sjogren-acr-eular"], ["asdas-esr", "asdas-esr"], ["leiden-ua", "leiden-ua"], ["pas-ra", "pas-ra"], ["pas2-ra", "pas2-ra"], ["axspa-treatment", "axspa-treatment"], ["psa-treatment", "psa-treatment"], ["ra-treatment", "ra-treatment"]]) if (TOOL_INFO[id]) TOOL_INFO[`rheum-${to}`] = TOOL_INFO[id];

// Vascular Surgery
TOOL_INFO["wifi"] = i("SVS WIfI stages limb threat from wound, ischemia and foot infection grades, giving 1-year amputation risk and revascularization benefit.", "Pick ulcer, gangrene and infection grades; choose the ischemia measure and enter its value.", ["Stage 1: very low", "Stage 2: low", "Stage 3: moderate", "Stage 4: high", "Stage 5: unsalvageable (clinical)"], "Chronic limb-threatening ischemia or diabetic foot ulcer.", "Not for acute limb ischemia, trauma or pure venous ulcers; re-score after treatment.");
TOOL_INFO["michigan-picc"] = i("Predicts PICC-associated upper-extremity DVT.", "Tick the risk factors and pick lumens and VTE history at PICC placement.", ["0: class I, 0.9%", "1–2: class II, 1.6%", "3–4: class III, 2.7%", "≥ 5: class IV, 4.7%"], "Adult medical inpatients before PICC placement.", "Not validated in surgical, paediatric or pregnant patients.");
for (const [id, to] of [["caprini", "caprini"], ["ariscat", "ariscat"], ["dasi", "dasi"], ["gupta-mica", "gupta-mica"], ["charlson", "charlson"], ["opiate-conversion", "opiate-conversion"], ["age-adjusted-d-dimer", "age-adjusted-d-dimer"], ["asa-ps", "asa-ps"], ["aub-has2", "aub-has2"], ["add-rs", "add-rs"], ["possum", "possum"], ["apfel", "apfel"], ["hestia", "hestia"], ["improve-vte", "improve-vte"], ["villalta", "villalta"], ["geneva-vte-prophylaxis", "geneva-vte-prophylaxis"], ["denver-bcvi", "denver-bcvi"], ["cpes", "cpes"], ["improvedd", "improvedd"], ["flacc", "flacc"], ["periop-anticoagulation", "periop-anticoagulation"], ["pons", "pons"]]) if (TOOL_INFO[id]) TOOL_INFO[`vasc-${to}`] = TOOL_INFO[id];

// Pain Management
TOOL_INFO["peg-scale"] = i("Three-item chronic pain measure: average pain and its interference with enjoyment of life and general activity.", "Rate each item 0–10 for the past week.", ["Mean of the three items, 0–10", "1–2 point fall = meaningful improvement"], "Chronic pain follow-up in primary care.", "Not for acute pain; no fixed severity cut-offs.");
for (const [id, to] of [["mme", "mme"], ["barthel", "barthel"], ["opiate-conversion", "opiate-conversion"], ["cows", "cows"], ["local-anesthetic-dose", "local-anesthetic-dose"], ["sins", "sins"], ["cage", "cage"], ["braden", "braden"], ["ort", "ort"], ["painad", "painad"], ["rdos", "rdos"], ["midas", "midas"], ["flacc", "flacc"], ["bps", "bps"], ["abbey-pain", "abbey-pain"], ["nvps", "nvps"], ["neuropathic-pain-scale", "neuropathic-pain-scale"], ["comm", "comm"], ["ort-oud", "ort-oud"], ["dire", "dire"], ["ndi", "ndi"], ["bops", "bops"], ["cheops", "cheops"]]) if (TOOL_INFO[id]) TOOL_INFO[`pain-${to}`] = TOOL_INFO[id];

// Clinical Nutrition
TOOL_INFO["waist-hip-ratio"] = i("Waist circumference divided by hip circumference, a measure of central fat distribution.", "Pick sex and enter waist and hip in cm.", ["Men ≥ 0.90: abdominal obesity", "Women ≥ 0.85: abdominal obesity"], "Cardiometabolic risk beyond BMI.", "Measure waist midway between lowest rib and iliac crest.");
TOOL_INFO["idf-dar"] = i("IDF-DAR score for the risk of fasting during Ramadan with diabetes.", "Pick one option for each of the 14 items.", ["0–3: low risk", "3.5–6: moderate", "> 6: high risk"], "Pre-Ramadan counselling for people with diabetes.", "May over-estimate risk in some patients; fasting remains the patient's choice.");
TOOL_INFO["body-roundness-index"] = i("BRI estimates body roundness and visceral fat from waist and height.", "Enter waist circumference and height in cm.", ["4.45–5.45: reference mortality", "≥ 6.91: HR 1.62"], "Cardiometabolic risk assessment.", "U-shaped relation with mortality in older adults.");
TOOL_INFO["c-peptide-glucose-ratio"] = i("C-peptide relative to glucose as a marker of endogenous insulin secretion.", "Choose fasting or postprandial, then enter C-peptide and glucose.", ["Postprandial < 2: insulin needed", "Fasting < 2 deficit, 2–5 impaired, > 5 preserved"], "Deciding on insulin therapy in diabetes.", "Falsely high in CKD (eGFR < 60).");
TOOL_INFO["canrisk"] = i("Canadian questionnaire for undiagnosed type 2 diabetes or prediabetes.", "Pick one option for each of the 12 items.", ["0–32: low to moderate", "33–42: high", "≥ 43: very high"], "Diabetes screening in adults.", "Validated in Canadian adults aged 40–74.");
for (const [id, to] of [["friedewald", "friedewald"], ["mentzer", "mentzer"], ["sampson-ldl", "sampson-ldl"], ["gir", "gir"], ["nrs-2002", "nrs-2002"], ["basal-energy", "basal-energy"], ["nutric", "nutric"], ["fat-free-mass", "fat-free-mass"], ["dast-10", "dast-10"], ["reid-colposcopic", "reid-colposcopic"], ["mets-ir", "mets-ir"], ["scoff", "scoff"], ["bam", "bam"], ["nri", "nri"], ["crafft", "crafft"], ["swede", "swede"], ["dds-17", "dds-17"], ["pons", "pons"]]) if (TOOL_INFO[id]) TOOL_INFO[`nutr-${to}`] = TOOL_INFO[id];

// Nephrology
TOOL_INFO["free-water-deficit"] = i("Litres of free water needed to lower sodium to the target.", "Pick sex and age group, enter weight and sodium (target defaults to 140).", ["Deficit = TBW × (Na / target − 1)"], "Hypernatraemia.", "Lower sodium ≤ 10 mEq/L per 24 h; correct volume first.");
TOOL_INFO["kfre"] = i("8-variable Kidney Failure Risk Equation: 5-year risk of dialysis or transplant.", "Enter age, sex, region, eGFR, ACR, albumin, phosphorus, bicarbonate and calcium.", ["> 3–5% at 5 years: nephrology referral"], "CKD G3–G5.", "Validated for eGFR < 60.");
TOOL_INFO["kegfr"] = i("Kinetic eGFR estimates GFR while creatinine is changing (AKI or recovery).", "Enter baseline creatinine, two creatinine values and the hours between them.", ["≤ 30 mL/min: 90% specific for AKI"], "AKI drug dosing and monitoring.", "Assumes a 1.5 mg/dL/day maximum creatinine rise.");
TOOL_INFO["mcmahon"] = i("Predicts death or AKI needing RRT in rhabdomyolysis.", "Pick age, sex, creatinine and phosphate bands; tick the other features.", ["< 6: low risk (~3%)", "≥ 6: renal protective therapy", "≥ 10: ~52%"], "Adults with CPK > 5,000 U/L within 72 h.", "Not for ESRD or CPK rise from MI.");
TOOL_INFO["rifle"] = i("RIFLE staging of acute kidney injury: Risk, Injury, Failure, Loss, ESRD.", "Pick creatinine, GFR and urine output bands; tick Loss or ESRD if applicable.", ["R, I, F by worst criterion", "L: RRT > 4 weeks", "E: dialysis > 3 months"], "Classifying AKI.", "AKI can exist with normal creatinine.");
TOOL_INFO["akin"] = i("AKIN definition and staging of acute kidney injury.", "Tick the definition criteria, pick creatinine and urine output bands.", ["Stage 1–3 by worst criterion", "RRT = stage 3"], "Classifying AKI within 48 h.", "Correct volume status before staging.");
for (const [id, to] of [["cockcroft-gault", "cockcroft-gault"], ["ckd-epi", "ckd-epi"], ["mdrd-gfr", "mdrd-gfr"], ["child-pugh", "child-pugh"], ["maintenance-fluids", "maintenance-fluids"], ["meld-na-optn", "meld-na-optn"], ["fena", "fena"], ["anion-gap", "anion-gap"], ["serum-osmolality", "serum-osmolality"], ["sodium-correction-rate", "sodium-correction-rate"], ["abg-analyzer", "abg-analyzer"], ["meld", "meld"], ["urine-protein-estimate", "urine-protein-estimate"], ["ckid-u25", "ckid-u25"], ["aap-hypertension", "aap-hypertension"], ["winters", "winters"], ["mehran", "mehran"], ["tsat", "tsat"], ["bicarbonate-deficit", "bicarbonate-deficit"], ["bedside-schwartz", "bedside-schwartz"], ["sodium-deficit", "sodium-deficit"], ["leibovich-2018", "leibovich-2018"], ["body-fluid-balance", "body-fluid-balance"], ["fuhrman-grade", "fuhrman-grade"], ["hfa-icos-myeloma", "hfa-icos-myeloma"], ["hfa-icos-vegf", "hfa-icos-vegf"], ["imdc-heng", "imdc-heng"], ["irae-nephritis", "irae-nephritis"], ["katz-adl", "katz-adl"], ["licurse", "licurse"], ["small-renal-masses", "small-renal-masses"], ["aua-renal-mass", "aua-renal-mass"], ["mekhail-motzer", "mekhail-motzer"], ["mskcc-recurrence", "mskcc-recurrence"], ["mskcc-motzer", "mskcc-motzer"], ["nrpe", "nrpe"], ["nri", "nri"], ["ins-outs", "ins-outs"], ["phenytoin-correction", "phenytoin-correction"], ["renal-nephrometry", "renal-nephrometry"], ["ssign", "ssign"], ["stone-score-ureteral", "stone-score-ureteral"], ["ttkg", "ttkg"], ["uiss", "uiss"], ["urine-anion-gap", "urine-anion-gap"], ["vexus", "vexus"], ["vurx", "vurx"]]) if (TOOL_INFO[id]) TOOL_INFO[`neph-${to}`] = TOOL_INFO[id];

// Endocrinology
TOOL_INFO["bwps"] = i("Burch-Wartofsky score estimates whether thyrotoxicosis is thyroid storm.", "Pick temperature, CNS, GI, heart rate and heart failure bands; tick AF and a precipitant.", ["< 25: unlikely", "25–44: impending storm", "≥ 45: thyroid storm likely"], "Adults with biochemical thyrotoxicosis.", "Clinical judgement remains essential.");
TOOL_INFO["findrisc"] = i("Finnish Diabetes Risk Score for 10-year type 2 diabetes risk.", "Answer the eight questions and enter waist.", ["0–3 very low", "9–12 moderate", "13–20 high", "≥ 21 very high"], "Diabetes risk screening in adults.", "Questionnaire, not a diagnostic test.");
TOOL_INFO["eoss"] = i("Edmonton Obesity Staging System grades obesity-related health impairment.", "Grade metabolic, physical and psychological domains; the stage is the highest grade.", ["0–1: prevention", "2: start obesity treatment", "3–4: intensive management"], "Adults with obesity.", "Do not use alone to exclude patients from surgery.");
TOOL_INFO["simon-broome"] = i("Simon Broome criteria for familial hypercholesterolaemia.", "Pick age, enter TC and/or LDL, tick xanthomas, DNA and family history.", ["Definite FH", "Possible FH", "Not met"], "Suspected FH.", "Exclude secondary causes of high cholesterol.");
for (const [id, to] of [["bmi-bsa", "bmi-bsa"], ["mdrd-gfr", "mdrd-gfr"], ["calcium-correction", "calcium-correction"], ["ideal-body-weight", "ideal-body-weight"], ["friedewald", "friedewald"], ["maintenance-fluids", "maintenance-fluids"], ["sodium-hyperglycemia", "sodium-hyperglycemia"], ["steroid-conversion", "steroid-conversion"], ["framingham-hard-chd", "framingham-hard-chd"], ["free-water-deficit", "free-water-deficit"], ["anion-gap", "anion-gap"], ["serum-osmolality", "serum-osmolality"], ["abg-analyzer", "abg-analyzer"], ["levothyroxine-dose", "levothyroxine-dose"], ["eag", "eag"], ["nafld-fibrosis", "nafld-fibrosis"], ["sampson-ldl", "sampson-ldl"], ["aa-gradient", "aa-gradient"], ["winters", "winters"], ["dutch-fh", "dutch-fh"], ["fracture-index", "fracture-index"], ["bicarbonate-deficit", "bicarbonate-deficit"], ["gir", "gir"], ["basal-energy", "basal-energy"], ["body-roundness-index", "body-roundness-index"], ["c-peptide-glucose-ratio", "c-peptide-glucose-ratio"], ["caroc", "caroc"], ["canrisk", "canrisk"], ["cdai", "cdai"], ["dds-17", "dds-17"], ["gps", "gps"], ["hfa-icos-raf-mek", "hfa-icos-raf-mek"], ["irae-diabetes", "irae-diabetes"], ["irae-hypothyroidism", "irae-hypothyroidism"], ["insulin-sensitivity", "insulin-sensitivity"], ["idf-dar", "idf-dar"], ["kawasaki", "kawasaki"], ["gastroparesis-acg", "gastroparesis-acg"], ["mets-ir", "mets-ir"], ["myxedema-coma", "myxedema-coma"], ["neuropathic-pain-scale", "neuropathic-pain-scale"], ["nyha", "nyha"], ["osiris", "osiris"], ["orai", "orai"], ["ost", "ost"], ["pedis", "pedis"], ["sodium-deficit", "sodium-deficit"], ["urine-anion-gap", "urine-anion-gap"], ["medped-fh", "medped-fh"], ["waist-hip-ratio", "waist-hip-ratio"]]) if (TOOL_INFO[id]) TOOL_INFO[`endo-${to}`] = TOOL_INFO[id];

// Hepatology
TOOL_INFO["bard"] = i("BARD score estimates advanced fibrosis risk in NAFLD/MASLD.", "Enter BMI, AST and ALT, and tick diabetes.", ["0–1: low risk", "2–4: higher risk"], "Adults with NAFLD/MASLD.", "Low PPV; mainly a rule-out tool.");
TOOL_INFO["clif-c-aclf"] = i("CLIF-C ACLF score for mortality in acute-on-chronic liver failure.", "Enter age and WBC; grade the six organ systems.", ["Higher = higher mortality", "≥ 70 at day 3–7: very high mortality"], "Patients with ACLF.", "Exact mortality percentages are not shown.");
for (const [id, to] of [["fib-4", "fib-4"], ["calcium-correction", "calcium-correction"], ["child-pugh", "child-pugh"], ["homa-ir", "homa-ir"], ["meld-combined", "meld-combined"], ["meld-na-optn", "meld-na-optn"], ["r-factor", "r-factor"], ["glasgow-blatchford", "glasgow-blatchford"], ["meld-na", "meld-na"], ["maddrey", "maddrey"], ["apri", "apri"], ["meld", "meld"], ["saag", "saag"], ["nafld-fibrosis", "nafld-fibrosis"], ["tsat", "tsat"], ["tg18-cholangitis", "tg18-cholangitis"], ["ranson", "ranson"], ["lille", "lille"], ["glasgow-imrie", "glasgow-imrie"], ["albi", "albi"], ["bclc", "bclc"], ["west-haven", "west-haven"], ["acetaminophen-nac", "acetaminophen-nac"], ["fatty-liver-index", "fatty-liver-index"], ["abic", "abic"], ["aclf-acg", "aclf-acg"], ["alcoholic-liver-disease-acg", "alcoholic-liver-disease-acg"], ["baws", "baws"], ["dili-acg", "dili-acg"], ["disorders-hepatic-mesenteric-acg", "disorders-hepatic-mesenteric-acg"], ["abnormal-liver-chemistries-acg", "abnormal-liver-chemistries-acg"], ["evendo", "evendo"], ["fni", "fni"], ["fong-crs", "fong-crs"], ["galad", "galad"], ["gahs", "gahs"], ["gps", "gps"], ["haps", "haps"], ["irae-hepatitis", "irae-hepatitis"], ["kings-college", "kings-college"], ["acg-liver-pregnancy", "acg-liver-pregnancy"], ["milan", "milan"], ["mgps", "mgps"], ["mrecist", "mrecist"], ["nafld-activity", "nafld-activity"], ["peld", "peld"], ["pancreatic-curable", "pancreatic-curable"], ["primary-sclerosing-cholangitis-acg", "primary-sclerosing-cholangitis-acg"], ["rebound-bilirubin", "rebound-bilirubin"], ["aih-score", "aih-score"], ["smast-g", "smast-g"], ["simplified-aih", "simplified-aih"], ["safe-score", "safe-score"], ["hcc-treatment-aasld", "hcc-treatment-aasld"], ["ukeld", "ukeld"]]) if (TOOL_INFO[id]) TOOL_INFO[`hep-${to}`] = TOOL_INFO[id];

// Trauma Surgery
TOOL_INFO["news2"] = i("NEWS2 track-and-trigger score for clinical deterioration.", "Pick each vital-sign band and enter SpO₂; tick hypercapnic failure to use SpO₂ Scale 2.", ["0–4 low", "3 in one parameter: red flag", "5–6 medium", "≥ 7 high"], "Adult inpatients and prehospital care.", "Not validated in under-16s or pregnancy.");
TOOL_INFO["fast-exam"] = i("Interprets the FAST ultrasound exam with haemodynamic status.", "Record each of the four views and whether the patient is stable.", ["Positive", "Equivocal", "Negative"], "Blunt or penetrating torso trauma.", "A negative FAST does not exclude injury.");
TOOL_INFO["ribs"] = i("Revised Intensity Battle Score for rib-fracture outcomes.", "Enter rib levels fractured and tick contusion, COPD, chest tube and GCS < 15.", ["≥ 12: ICU triage"], "Adults with blunt rib fractures.", "Not for penetrating chest injury.");
for (const [id, to] of [["cockcroft-gault", "cockcroft-gault"], ["map", "map"], ["caprini", "caprini"], ["gcs", "gcs"], ["pecarn-head", "pecarn-head"], ["canadian-ct-head", "canadian-ct-head"], ["opiate-conversion", "opiate-conversion"], ["abg-analyzer", "abg-analyzer"], ["gupta-resp-failure", "gupta-resp-failure"], ["ich-score", "ich-score"], ["asa-ps", "asa-ps"], ["aub-has2", "aub-has2"], ["canadian-cspine", "canadian-cspine"], ["gupta-pneumonia", "gupta-pneumonia"], ["bicarbonate-deficit", "bicarbonate-deficit"], ["nexus-head-ct", "nexus-head-ct"], ["mews", "mews"], ["nexus-cspine", "nexus-cspine"], ["shock-index", "shock-index"], ["stumbl", "stumbl"], ["parkland", "parkland"], ["gcs-pupils", "gcs-pupils"], ["ais-inhalation", "ais-inhalation"], ["abc-transfusion", "abc-transfusion"], ["blood-volume", "blood-volume"], ["cci-platelets", "cci-platelets"], ["egri", "egri"], ["impact-tbi", "impact-tbi"], ["infant-scalp-score", "infant-scalp-score"], ["iss", "iss"], ["katz-adl", "katz-adl"], ["mess", "mess"], ["denver-bcvi", "denver-bcvi"], ["mallampati", "mallampati"], ["new-orleans-head", "new-orleans-head"], ["nhfs", "nhfs"], ["ottawa-knee", "ottawa-knee"], ["pecarn-iai", "pecarn-iai"], ["pgcs", "pgcs"], ["nexus-ii-peds", "nexus-ii-peds"], ["pedsrc", "pedsrc"], ["pts", "pts"], ["nsurg-periop-anticoagulation", "nsurg-periop-anticoagulation"], ["pons", "pons"], ["pittsburgh-knee", "pittsburgh-knee"], ["rts", "rts"], ["ribscore", "ribscore"], ["scarf", "scarf"], ["sipa", "sipa"], ["sickle-rbc-exchange", "sickle-rbc-exchange"], ["sms-motor", "sms-motor"], ["sins", "sins"], ["slics", "slics"], ["tash", "tash"], ["flacc", "flacc"], ["tlics", "tlics"], ["triss", "triss"], ["vexus", "vexus"], ["wound-closure", "wound-closure"]]) if (TOOL_INFO[id]) TOOL_INFO[`trauma-${to}`] = TOOL_INFO[id];

// Neurologic Critical Care
TOOL_INFO["cpot"] = i("Critical-Care Pain Observation Tool rates observed pain in ICU patients who cannot self-report.", "Say whether the patient is intubated, then score face, body movements, muscle tension and ventilator compliance or vocalisation.", ["≤ 2: minimal or no pain", "> 2: unacceptable pain"], "Adult ICU patients unable to self-report.", "Self-report remains the gold standard when possible.");
TOOL_INFO["mrc-icu"] = i("MRC-ICU scores medication regimen complexity in the ICU.", "Enter the number of agents in each class and tick the other items.", ["< 10: low complexity", "≥ 10: high complexity"], "Adult ICU patients.", "Not a stand-alone prognostic tool.");
for (const [id, to] of [["map", "map"], ["nihss", "nihss"], ["barthel", "barthel"], ["sodium-correction-rate", "sodium-correction-rate"], ["sofa-2", "sofa-2"], ["ich-score", "ich-score"], ["ett-depth-tv", "ett-depth-tv"], ["mrs", "mrs"], ["nexus-head-ct", "nexus-head-ct"], ["four-score", "four-score"], ["ivt-contraindications", "ivt-contraindications"], ["rass", "rass"], ["phases", "phases"], ["sins", "sins"], ["abc-2", "abc-2"], ["oxygenation-index", "oxygenation-index"], ["aspects", "aspects"], ["ottawa-sah", "ottawa-sah"], ["mbig", "mbig"], ["braden", "braden"], ["ice-score", "ice-score"], ["hunt-hess", "hunt-hess"], ["go-far", "go-far"], ["phenytoin-correction", "phenytoin-correction"], ["ischemic-stroke-collection", "ischemic-stroke-collection"], ["2helps2b", "2helps2b"], ["arc-hbr", "arc-hbr"], ["ascod", "ascod"], ["astral", "astral"], ["bps", "bps"], ["catch", "catch"], ["cpp", "cpp"], ["chalice", "chalice"], ["chip-rule", "chip-rule"], ["esus", "esus"], ["fast-ed", "fast-ed"], ["fisher-sah", "fisher-sah"], ["func-score", "func-score"], ["garfield-af", "garfield-af"], ["gi-gpa", "gi-gpa"], ["hat-score", "hat-score"], ["hints", "hints"], ["icans", "icans"], ["impact-tbi", "impact-tbi"], ["infant-scalp-score", "infant-scalp-score"], ["mtoq-4", "mtoq-4"], ["modified-fisher", "modified-fisher"], ["mnihss", "mnihss"], ["mrs-9q", "mrs-9q"], ["nexus-chest-ct", "nexus-chest-ct"], ["breast-ca-brain-mets", "breast-ca-brain-mets"], ["nvps", "nvps"], ["palchak", "palchak"], ["nexus-ii-peds", "nexus-ii-peds"], ["pre-score", "pre-score"], ["rdos", "rdos"], ["sich-score", "sich-score"], ["sedan", "sedan"], ["setscore", "setscore"], ["slics", "slics"], ["tnk-dosing", "tnk-dosing"], ["tdn-grade", "tdn-grade"], ["tlics", "tlics"], ["thrive", "thrive"], ["tpa-dosing", "tpa-dosing"], ["triss", "triss"]]) if (TOOL_INFO[id]) TOOL_INFO[`ncc-${to}`] = TOOL_INFO[id];

// Geriatrics
TOOL_INFO["4at"] = i("4AT is a rapid delirium screen for older patients.", "Score alertness, AMT4, months backwards and acute change or fluctuation.", ["0: unlikely", "1–3: possible cognitive impairment", "≥ 4: possible delirium"], "Older adults in hospital or ED.", "Screening tool; confirm with clinical assessment.");
TOOL_INFO["qsofa"] = i("qSOFA flags infected patients outside the ICU at high risk of death.", "Tick altered mentation, RR ≥ 22 and SBP ≤ 100.", ["0–1: not high risk", "2–3: high risk"], "Adults with suspected infection outside the ICU.", "Not recommended as a single sepsis screening tool.");
TOOL_INFO["cirs-g"] = i("CIRS-G rates chronic illness burden across 14 organ systems.", "Rate each system 0–4 by its most severe problem.", ["Total 0–56", "Severity index = total ÷ systems endorsed"], "Older adults with multimorbidity.", "No fixed cut-offs.");
TOOL_INFO["hospital-score"] = i("HOSPITAL score predicts potentially avoidable 30-day readmission.", "Enter the seven discharge items.", ["0–4 low", "5–6 intermediate", "≥ 7 high"], "Medical inpatients at discharge.", "Not validated in surgical patients.");
for (const [id, to] of [["cockcroft-gault", "cockcroft-gault"], ["bmi-bsa", "bmi-bsa"], ["cha2ds2-vasc", "cha2ds2-vasc"], ["mdrd-gfr", "mdrd-gfr"], ["calcium-correction", "calcium-correction"], ["ideal-body-weight", "ideal-body-weight"], ["wells-dvt", "wells-dvt"], ["has-bled", "has-bled"], ["dasi", "dasi"], ["gcs", "gcs"], ["framingham-hard-chd", "framingham-hard-chd"], ["free-water-deficit", "free-water-deficit"], ["curb-65", "curb-65"], ["charlson", "charlson"], ["fena", "fena"], ["canadian-ct-head", "canadian-ct-head"], ["barthel", "barthel"], ["age-adjusted-d-dimer", "age-adjusted-d-dimer"], ["feurea", "feurea"], ["cows", "cows"], ["copd-cat", "copd-cat"], ["eag", "eag"], ["chads2", "chads2"], ["six-mwd", "six-mwd"], ["abbey-pain", "abbey-pain"], ["amt-10", "amt-10"], ["amt-4", "amt-4"], ["adhere", "adhere"], ["atria-stroke", "atria-stroke"], ["audit-c", "audit-c"], ["berg-balance", "berg-balance"], ["bicarbonate-deficit", "bicarbonate-deficit"], ["bode", "bode"], ["braden", "braden"], ["cage", "cage"], ["caroc", "caroc"], ["carg-tt", "carg-tt"], ["cart", "cart"], ["crash", "crash"], ["cam-icu", "cam-icu"], ["crusade", "crusade"], ["clinical-frailty", "clinical-frailty"], ["idsa-influenza", "idsa-influenza"], ["drip", "drip"], ["fracture-index", "fracture-index"], ["g8-geriatric", "g8-geriatric"], ["gds-15", "gds-15"], ["gold-copd", "gold-copd"], ["go-far", "go-far"], ["gwtg-hf", "gwtg-hf"], ["ham-a", "ham-a"], ["ham-d", "ham-d"], ["hemorr2hages", "hemorr2hages"], ["immunization-schedule", "immunization-schedule"], ["iwg2-alzheimer", "iwg2-alzheimer"], ["must", "must"], ["asymptomatic-bacteriuria", "asymptomatic-bacteriuria"], ["mfis", "mfis"], ["moca", "moca"], ["ndi", "ndi"], ["neuropathic-pain-scale", "neuropathic-pain-scale"], ["nincds-adrda", "nincds-adrda"], ["nhfs", "nhfs"], ["osiris", "osiris"], ["orai", "orai"], ["ost", "ost"], ["painad", "painad"], ["rhmp-30", "rhmp-30"], ["smast-g", "smast-g"], ["mfis-5", "mfis-5"], ["smart-cop", "smart-cop"], ["west-haven", "west-haven"]]) if (TOOL_INFO[id]) TOOL_INFO[`geri-${to}`] = TOOL_INFO[id];

// Infectious Disease
TOOL_INFO["sirs-criteria"] = i("SIRS, sepsis and septic shock criteria (Sepsis-1/2 definitions).", "Tick the four SIRS items, infection and the severity features.", ["≥ 2 SIRS criteria = SIRS", "+ infection = sepsis", "+ hypoperfusion = severe sepsis", "+ refractory hypotension = septic shock"], "Adults with suspected infection.", "Sepsis-3 uses SOFA/qSOFA instead.");
TOOL_INFO["rasp"] = i("RASP estimates HIV transmission risk after an exposure.", "Pick source, inoculum type, route and volume.", ["≥ 1/1,000: PEP indicated", "1/1,000–1/10,000: recommended but optional", "< 1/100,000: not indicated"], "Occupational and non-occupational exposures.", "Always test the source and involve ID.");
TOOL_INFO["shorr"] = i("Shorr 2013 score estimates MRSA risk in hospitalised pneumonia.", "Tick each risk factor.", ["0–1 low", "2–5 intermediate", "6–10 high"], "Adults hospitalised with pneumonia.", "Use with local MRSA prevalence.");
for (const [id, to] of [["fib-4", "fib-4"], ["centor-mcisaac", "centor-mcisaac"], ["curb-65", "curb-65"], ["psi-port", "psi-port"], ["lights-criteria", "lights-criteria"], ["anc", "anc"], ["lrinec", "lrinec"], ["rox-index", "rox-index"], ["qsofa", "qsofa"], ["duke-ie", "duke-ie"], ["sf-ratio", "sf-ratio"], ["westley-croup", "westley-croup"], ["mascc", "mascc"], ["duke-iscvid", "duke-iscvid"], ["phoenix-sepsis", "phoenix-sepsis"], ["smart-cop", "smart-cop"], ["fleischner", "fleischner"], ["kocher", "kocher"], ["berlin-ards", "berlin-ards"], ["alc", "alc"], ["virsta", "virsta"], ["4c-mortality", "4c-mortality"], ["bacterial-meningitis-score", "bacterial-meningitis-score"], ["ckd-hiv", "ckd-hiv"], ["cisne", "cisne"], ["acep-fever-under-2", "acep-fever-under-2"], ["cpis", "cpis"], ["chosen", "chosen"], ["corc", "corc"], ["acute-diarrhea-acg", "acute-diarrhea-acg"], ["drip", "drip"], ["face-drops", "face-drops"], ["paxlovid", "paxlovid"], ["jones-arf", "jones-arf"], ["kawasaki", "kawasaki"], ["lips", "lips"], ["mulbsta", "mulbsta"], ["pedis", "pedis"], ["piro-cap", "piro-cap"], ["priest", "priest"], ["qcsi", "qcsi"], ["reid-colposcopic", "reid-colposcopic"], ["rule-of-7s-lyme", "rule-of-7s-lyme"], ["sic-score", "sic-score"], ["scap", "scap"], ["static-compliance", "static-compliance"], ["stool-osmotic-gap", "stool-osmotic-gap"], ["swede", "swede"], ["tonsillectomy-guideline", "tonsillectomy-guideline"], ["helicobacter-pylori-infection-acg", "helicobacter-pylori-infection-acg"], ["sulf-fast", "sulf-fast"], ["utah-covid", "utah-covid"]]) if (TOOL_INFO[id]) TOOL_INFO[`id-${to}`] = TOOL_INFO[id];
for (const [id, to] of [["isth-bat", "isth-bat"], ["acute-leukemia-workup", "acute-leukemia-workup"]]) if (TOOL_INFO[id]) TOOL_INFO[`ped-${to}`] = TOOL_INFO[id];

// Primary Care
TOOL_INFO["prevent"] = i("PREVENT estimates 10- and 30-year risk of total CVD, ASCVD and heart failure in adults 30–79 without CVD.", "Enter sex, age, lipids, SBP, eGFR, BMI and risk factors.", ["10-yr ASCVD < 3% low", "3–< 5% borderline", "5–< 10% intermediate", "≥ 10% high"], "Primary prevention in adults without known CVD.", "Base model only (no uACR, HbA1c or SDI add-ons).");
TOOL_INFO["martin-ldl"] = i("The Martin equation estimates LDL-C using an adjustable TG:VLDL factor.", "Enter total cholesterol, HDL and triglycerides in mg/dL.", ["< 100 optimal", "130–159 borderline high", "≥ 190 very high"], "Standard lipid panels, especially at low LDL-C.", "Less accurate when TG ≥ 400 mg/dL.");
TOOL_INFO["benzo-conversion"] = i("Converts a daily benzodiazepine dose to an approximately equivalent dose of another.", "Pick the current drug, daily dose and target drug.", ["Result shows the factor-based dose and its range"], "Switching or tapering benzodiazepines.", "Start at the low end; not for status epilepticus or alcohol withdrawal.");
for (const [id, to] of [["pmr-acr-eular", "pmr-acr-eular"], ["acr-eular-gout", "acr-eular-gout"], ["sjogren-acr-eular", "sjogren-acr-eular"], ["duke-iscvid", "duke-iscvid"], ["4at", "4at"], ["4peps", "4peps"], ["six-mwd", "six-mwd"], ["abbey-pain", "abbey-pain"], ["amt-10", "amt-10"], ["amt-4", "amt-4"], ["abcd2", "abcd2"], ["acetaminophen-nac", "acetaminophen-nac"], ["acute-gout-rule", "acute-gout-rule"], ["ain-risk", "ain-risk"], ["ap-prediction", "ap-prediction"], ["asco-endocrine-hr", "asco-endocrine-hr"], ["asrs", "asrs"], ["age-adjusted-d-dimer", "age-adjusted-d-dimer"], ["age-adjusted-esr-crp", "age-adjusted-esr-crp"], ["akin", "akin"], ["ascod", "ascod"], ["ascvd-pce", "ascvd-pce"], ["ascvd-statin", "ascvd-statin"], ["airq", "airq"], ["api", "api"], ["atria-bleeding", "atria-bleeding"], ["atria-stroke", "atria-stroke"], ["audit-c", "audit-c"], ["ausdrisk", "ausdrisk"], ["bard", "bard"], ["beam-value", "beam-value"], ["bars", "bars"], ["berg-balance", "berg-balance"], ["bishop", "bishop"], ["rehab-bmi", "rehab-bmi"], ["body-roundness-index", "body-roundness-index"], ["braden", "braden"], ["bam", "bam"], ["bristol-stool", "bristol-stool"], ["c-peptide-glucose-ratio", "c-peptide-glucose-ratio"], ["cage", "cage"], ["calcium-correction", "calcium-correction"], ["caroc", "caroc"], ["ccs-angina", "ccs-angina"], ["canadian-ct-head", "canadian-ct-head"], ["canrisk", "canrisk"], ["fick-cardiac-output", "fick-cardiac-output"], ["cts-6", "cts-6"], ["cart", "cart"], ["caspar", "caspar"], ["cns-ipi", "cns-ipi"], ["chads-65", "chads-65"], ["chads2", "chads2"], ["cha2ds2-va", "cha2ds2-va"], ["cha2ds2-vasc", "cha2ds2-vasc"], ["asco-her2-negative", "asco-her2-negative"], ["ckid-u25", "ckid-u25"], ["ckd-hiv", "ckd-hiv"], ["ciwa-b", "ciwa-b"], ["ishihara", "ishihara"], ["c-diva", "c-diva"], ["copd-cat", "copd-cat"], ["qtc", "qtc"], ["rpi", "rpi"], ["cows", "cows"], ["crb-65", "crb-65"], ["cockcroft-gault", "cockcroft-gault"], ["cirs-g", "cirs-g"], ["comm", "comm"], ["crs-grading", "crs-grading"], ["dash-vte", "dash-vte"], ["dhaka", "dhaka"], ["dds-17", "dds-17"], ["barretts-esophagus-acg", "barretts-esophagus-acg"], ["celiac-disease-acg", "celiac-disease-acg"], ["idsa-influenza", "idsa-influenza"], ["dipss", "dipss"], ["dire", "dire"], ["doac-score", "doac-score"], ["dast-10", "dast-10"], ["drip", "drip"], ["dsm5-bed", "dsm5-bed"], ["dsm5-ptsd", "dsm5-ptsd"], ["dapt-score", "dapt-score"], ["delta-p", "delta-p"], ["duval-cibmtr", "duval-cibmtr"], ["eat-sleep-console", "eat-sleep-console"], ["eoss", "eoss"], ["face-drops", "face-drops"], ["fib-4", "fib-4"], ["fni", "fni"], ["fast-ed", "fast-ed"], ["vaco", "vaco"], ["fena", "fena"], ["feurea", "feurea"], ["fracture-index", "fracture-index"], ["framingham-hf", "framingham-hf"], ["framingham-hard-chd", "framingham-hard-chd"], ["friedewald", "friedewald"], ["gad-7", "gad-7"], ["garfield-af", "garfield-af"], ["gipss", "gipss"], ["gds-15", "gds-15"], ["gillmore-attr", "gillmore-attr"], ["gmaws", "gmaws"], ["gir", "gir"], ["grogan-attr", "grogan-attr"], ["ham-a", "ham-a"], ["ham-d", "ham-d"], ["has-bled", "has-bled"], ["esmo-hereditary-crc", "esmo-hereditary-crc"], ["hiri-msm", "hiri-msm"], ["homa-ir", "homa-ir"], ["hospital-score", "hospital-score"], ["ideal-body-weight", "ideal-body-weight"], ["immunization-schedule", "immunization-schedule"], ["improve-vte", "improve-vte"], ["improvedd", "improvedd"], ["i-see", "i-see"], ["paxlovid", "paxlovid"], ["infant-scalp-score", "infant-scalp-score"], ["acute-leukemia-workup", "acute-leukemia-workup"], ["insulin-sensitivity", "insulin-sensitivity"], ["interchest", "interchest"], ["icc-pmf", "icc-pmf"], ["sm-icc", "sm-icc"], ["idf-dar", "idf-dar"], ["iota-simple", "iota-simple"], ["isth-bat", "isth-bat"], ["jones-arf", "jones-arf"], ["katz-adl", "katz-adl"], ["kruis", "kruis"], ["lights-criteria", "lights-criteria"], ["mdi", "mdi"], ["must", "must"], ["malt-ipi", "malt-ipi"], ["asymptomatic-bacteriuria", "asymptomatic-bacteriuria"], ["cholesterol-management", "cholesterol-management"], ["manning", "manning"], ["marburg", "marburg"], ["maps", "maps"], ["aua-localized-prostate", "aua-localized-prostate"], ["mdrd-gfr", "mdrd-gfr"], ["breast-risk-reduction-uspstf", "breast-risk-reduction-uspstf"], ["mentzer", "mentzer"], ["menza", "menza"], ["mets-ir", "mets-ir"], ["michigan-picc", "michigan-picc"], ["midas", "midas"], ["mtoq-4", "mtoq-4"], ["mapi", "mapi"], ["moca", "moca"], ["mdq", "mdq"], ["mme", "mme"], ["eau-mibc-metastatic", "eau-mibc-metastatic"], ["mipss70", "mipss70"], ["mysec-pm", "mysec-pm"], ["nafld-activity", "nafld-activity"], ["nccn-ipi", "nccn-ipi"], ["ndi", "ndi"], ["neuropathic-pain-scale", "neuropathic-pain-scale"], ["nyha", "nyha"], ["breast-ca-brain-mets", "breast-ca-brain-mets"], ["nirudak", "nirudak"], ["nri", "nri"], ["oakland", "oakland"], ["ort", "ort"], ["osiris", "osiris"], ["orai", "orai"], ["ost", "ost"], ["ottawa-ankle", "ottawa-ankle"], ["ottawa-hf", "ottawa-hf"], ["ottawa-knee", "ottawa-knee"], ["painad", "painad"], ["pas-ra", "pas-ra"], ["pas2-ra", "pas2-ra"], ["pecarn-cspine", "pecarn-cspine"], ["pecarn-head", "pecarn-head"], ["pecarn-febrile-infant", "pecarn-febrile-infant"], ["pram", "pram"], ["perc", "perc"], ["phoenix-sepsis", "phoenix-sepsis"], ["phq-9", "phq-9"], ["pittsburgh-knee", "pittsburgh-knee"], ["pcp-hf", "pcp-hf"], ["pawss", "pawss"], ["pregnancy-due-dates", "pregnancy-due-dates"], ["puqe", "puqe"], ["piama", "piama"], ["prevention-hepatitis-b-aga", "prevention-hepatitis-b-aga"], ["pc-ptsd-5", "pc-ptsd-5"], ["cvd-primary-prevention", "cvd-primary-prevention"], ["psi-port", "psi-port"], ["qsofa", "qsofa"], ["qids-sr16", "qids-sr16"], ["gbm-radiation", "gbm-radiation"], ["reid-colposcopic", "reid-colposcopic"], ["rfm", "rfm"], ["rcri", "rcri"], ["ort-oud", "ort-oud"], ["rifle", "rifle"], ["rse", "rse"], ["rome-ii-irritable-bowel-syndrome", "rome-ii-irritable-bowel-syndrome"], ["rome-iii-irritable-bowel-syndrome", "rome-iii-irritable-bowel-syndrome"], ["rome-iv-functional-heartburn", "rome-iv-functional-heartburn"], ["rome-iv-belching-disorders", "rome-iv-belching-disorders"], ["rome-iv-biliary-pain", "rome-iv-biliary-pain"], ["rome-iv-cannabinoid-hyperemesis-syndrome", "rome-iv-cannabinoid-hyperemesis-syndrome"], ["rome-iv-centrally-mediated-abdominal", "rome-iv-centrally-mediated-abdominal"], ["rome-iv-child-abdominal-migraine", "rome-iv-child-abdominal-migraine"], ["rome-iv-child-aerophagia", "rome-iv-child-aerophagia"], ["rome-iv-child-cyclic-vomiting", "rome-iv-child-cyclic-vomiting"], ["rome-iv-child-functional-abdominal", "rome-iv-child-functional-abdominal"], ["rome-iv-child-functional-constipation", "rome-iv-child-functional-constipation"], ["rome-iv-child-functional-dyspepsia", "rome-iv-child-functional-dyspepsia"], ["rome-iv-child-functional-nausea", "rome-iv-child-functional-nausea"], ["rome-iv-child-irritable-bowel", "rome-iv-child-irritable-bowel"], ["rome-iv-child-non-retentive", "rome-iv-child-non-retentive"], ["rome-iv-child-rumination-syndrome", "rome-iv-child-rumination-syndrome"], ["rome-iv-chronic-nausea-vomiting", "rome-iv-chronic-nausea-vomiting"], ["rome-iv-cyclic-vomiting-syndrome", "rome-iv-cyclic-vomiting-syndrome"], ["rome-iv-fecal-incontinence", "rome-iv-fecal-incontinence"], ["rome-iv-functional-abdominal-bloating", "rome-iv-functional-abdominal-bloating"], ["rome-iv-functional-anorectal-pain", "rome-iv-functional-anorectal-pain"], ["rome-iv-functional-biliary-sphincter", "rome-iv-functional-biliary-sphincter"], ["rome-iv-functional-chest-pain", "rome-iv-functional-chest-pain"], ["rome-iv-functional-constipation", "rome-iv-functional-constipation"], ["rule-of-nines", "rule-of-nines"], ["sampson-ldl", "sampson-ldl"], ["sf-syncope", "sf-syncope"], ["scorma", "scorma"], ["acp-breast-screening", "acp-breast-screening"], ["colorectal-cancer-screening-acg", "colorectal-cancer-screening-acg"], ["slnb-melanoma", "slnb-melanoma"], ["scorten", "scorten"], ["shanghai", "shanghai"], ["smast-g", "smast-g"], ["slicc-2012", "slicc-2012"], ["rema", "rema"], ["sins", "sins"], ["safe-score", "safe-score"], ["steroid-conversion", "steroid-conversion"], ["stone-score-ureteral", "stone-score-ureteral"], ["sudbury-vertigo", "sudbury-vertigo"], ["swede", "swede"], ["score2", "score2"], ["score2-diabetes", "score2-diabetes"], ["score2-op", "score2-op"], ["rehab-crafft", "rehab-crafft"], ["scoff", "scoff"], ["tsat", "tsat"], ["travis", "travis"], ["sulf-fast", "sulf-fast"], ["vbac-flamm", "vbac-flamm"], ["uro-vurx", "uro-vurx"], ["visual-acuity-snellen", "visual-acuity-snellen"], ["wells-dvt", "wells-dvt"], ["west-haven", "west-haven"], ["wexner", "wexner"], ["wisconsin-facial-ct", "wisconsin-facial-ct"], ["wat-1", "wat-1"], ["sm-who", "sm-who"], ["wound-closure", "wound-closure"], ["wifi", "wifi"]]) if (TOOL_INFO[id]) TOOL_INFO[`prim-${to}`] = TOOL_INFO[id];
for (const [id, to] of [["acr-eular-ra", "acr-eular-ra"], ["pmr-acr-eular", "pmr-acr-eular"], ["acr-eular-gout", "acr-eular-gout"], ["sjogren-acr-eular", "sjogren-acr-eular"], ["duke-iscvid", "duke-iscvid"], ["2helps2b", "2helps2b"], ["4peps", "4peps"], ["4c-mortality", "4c-mortality"], ["six-mwd", "six-mwd"], ["aa-gradient", "aa-gradient"], ["abbey-pain", "abbey-pain"], ["amt-10", "amt-10"], ["amt-4", "amt-4"], ["abcd2", "abcd2"], ["alc", "alc"], ["anc", "anc"], ["aas", "aas"], ["arc-hbr", "arc-hbr"], ["acef-ii", "acef-ii"], ["acetaminophen-nac", "acetaminophen-nac"], ["action-icu", "action-icu"], ["adhere", "adhere"], ["acute-gout-rule", "acute-gout-rule"], ["ain-risk", "ain-risk"], ["ap-prediction", "ap-prediction"], ["adapt", "adapt"], ["asco-endocrine-hr", "asco-endocrine-hr"], ["asco-biliary-adjuvant", "asco-biliary-adjuvant"], ["asrs", "asrs"], ["ace-score", "ace-score"], ["age-adjusted-esr-crp", "age-adjusted-esr-crp"], ["akin", "akin"], ["aspects", "aspects"], ["albi", "albi"], ["aldrete", "aldrete"], ["alt-70", "alt-70"], ["altitude-perc", "altitude-perc"], ["ada-risk", "ada-risk"], ["ipss-aua-si", "ipss-aua-si"], ["antivenom-crofab", "antivenom-crofab"], ["apache-ii", "apache-ii"], ["apfel", "apfel"], ["abg-analyzer", "abg-analyzer"], ["ascod", "ascod"], ["ascvd-pce", "ascvd-pce"], ["ascvd-statin", "ascvd-statin"], ["apri", "apri"], ["airq", "airq"], ["api", "api"], ["atlas-cdi", "atlas-cdi"], ["atria-bleeding", "atria-bleeding"], ["audit-c", "audit-c"], ["awol", "awol"], ["bap-65", "bap-65"], ["bclc", "bclc"], ["bard", "bard"], ["bjh-dysphagia", "bjh-dysphagia"], ["barthel", "barthel"], ["sports-bee", "sports-bee"], ["bastion", "bastion"], ["beam-value", "beam-value"], ["bars", "bars"], ["bops", "bops"], ["benzo-conversion", "benzo-conversion"], ["berg-balance", "berg-balance"], ["berlin-ards", "berlin-ards"], ["bicarbonate-deficit", "bicarbonate-deficit"], ["bisap", "bisap"], ["bishop", "bishop"], ["blast-lung", "blast-lung"], ["blood-volume", "blood-volume"], ["rehab-bmi", "rehab-bmi"], ["bode", "bode"], ["body-fluid-balance", "body-fluid-balance"], ["body-roundness-index", "body-roundness-index"], ["boston-syncope", "boston-syncope"], ["bova", "bova"], ["braden", "braden"], ["bam", "bam"], ["baws", "baws"], ["bristol-stool", "bristol-stool"], ["brugada-vt", "brugada-vt"], ["bun-creatinine-ratio", "bun-creatinine-ratio"], ["c-peptide-glucose-ratio", "c-peptide-glucose-ratio"], ["cage", "cage"], ["cahp", "cahp"], ["calcium-correction", "calcium-correction"], ["cambridge-diabetes", "cambridge-diabetes"], ["caroc", "caroc"], ["canadian-cspine", "canadian-cspine"], ["ccs-angina", "ccs-angina"], ["canadian-ct-head", "canadian-ct-head"], ["canrisk", "canrisk"], ["canadian-tia", "canadian-tia"], ["caprini", "caprini"], ["fick-cardiac-output", "fick-cardiac-output"], ["cardiac-power-output", "cardiac-power-output"], ["cv-risk-collection", "cv-risk-collection"], ["cts-6", "cts-6"], ["cart", "cart"], ["caspar", "caspar"], ["centor-mcisaac", "centor-mcisaac"], ["cns-ipi", "cns-ipi"], ["cha2ds2-va", "cha2ds2-va"], ["cha2ds2-vasc", "cha2ds2-vasc"], ["chads-65", "chads-65"], ["chads2", "chads2"], ["charlson", "charlson"], ["asco-her2-negative", "asco-her2-negative"], ["child-pugh", "child-pugh"], ["cheops", "cheops"], ["ckid-u25", "ckid-u25"], ["ciwa-ar", "ciwa-ar"], ["ckd-hiv", "ckd-hiv"], ["clif-c-aclf", "clif-c-aclf"], ["cisne", "cisne"], ["ciwa-b", "ciwa-b"], ["cpis", "cpis"], ["ishihara", "ishihara"], ["c-ssrs", "c-ssrs"], ["cpes", "cpes"], ["c-diva", "c-diva"], ["cam-icu", "cam-icu"], ["ivt-contraindications", "ivt-contraindications"], ["copd-cat", "copd-cat"], ["qtc", "qtc"], ["rpi", "rpi"], ["chosen", "chosen"], ["corc", "corc"], ["covid-gram", "covid-gram"], ["cows", "cows"], ["crb-65", "crb-65"], ["cockcroft-gault", "cockcroft-gault"], ["cdai", "cdai"], ["crusade", "crusade"], ["clinical-frailty", "clinical-frailty"], ["cirs-g", "cirs-g"], ["curb-65", "curb-65"], ["comm", "comm"], ["crs-grading", "crs-grading"], ["dash-vte", "dash-vte"], ["decaf", "decaf"], ["denver-hiv", "denver-hiv"], ["diabetes-hospital-ada", "diabetes-hospital-ada"], ["dds-17", "dds-17"], ["dka-mpm", "dka-mpm"], ["barretts-esophagus-acg", "barretts-esophagus-acg"], ["idsa-influenza", "idsa-influenza"], ["diastolic-shock-index", "diastolic-shock-index"], ["digifab", "digifab"], ["dipss", "dipss"], ["dire", "dire"], ["doac-score", "doac-score"], ["dast-10", "dast-10"], ["drip", "drip"], ["dsm5-bed", "dsm5-bed"], ["dsm5-bipolar", "dsm5-bipolar"], ["dsm5-mdd", "dsm5-mdd"], ["dsm5-ptsd", "dsm5-ptsd"], ["du-bois-ipf", "du-bois-ipf"], ["dapt-score", "dapt-score"], ["dasi", "dasi"], ["duke-ie", "duke-ie"], ["duke-treadmill", "duke-treadmill"], ["dutch-fh", "dutch-fh"], ["delta-p", "delta-p"], ["duval-cibmtr", "duval-cibmtr"], ["ecog-ps", "ecog-ps"], ["easi", "easi"], ["eoss", "eoss"], ["esas-r", "esas-r"], ["ehmrg", "ehmrg"], ["ett-depth-tv", "ett-depth-tv"], ["eag", "eag"], ["peak-flow", "peak-flow"], ["euromacs-rhf", "euromacs-rhf"], ["euroscore-ii", "euroscore-ii"], ["evendo", "evendo"], ["fatty-liver-index", "fatty-liver-index"], ["feverpain", "feverpain"], ["fib-4", "fib-4"], ["fni", "fni"], ["fast-ed", "fast-ed"], ["figo-ovarian", "figo-ovarian"], ["findrisc", "findrisc"], ["fleischner", "fleischner"], ["flipi", "flipi"], ["flipi-24", "flipi-24"], ["vaco", "vaco"], ["fena", "fena"], ["feurea", "feurea"], ["fracture-index", "fracture-index"], ["framingham-hard-chd", "framingham-hard-chd"], ["free-water-deficit", "free-water-deficit"], ["friedewald", "friedewald"], ["fuhrman-grade", "fuhrman-grade"], ["gad-7", "gad-7"], ["galad", "galad"], ["ganzoni", "ganzoni"], ["gap-ipf", "gap-ipf"], ["garfield-af", "garfield-af"], ["gipss", "gipss"], ["geneva-vte-prophylaxis", "geneva-vte-prophylaxis"], ["geneva-revised", "geneva-revised"], ["gds-15", "gds-15"], ["gillmore-attr", "gillmore-attr"], ["gahs", "gahs"], ["gcs", "gcs"], ["gps", "gps"], ["glasgow-blatchford", "glasgow-blatchford"], ["glasgow-imrie", "glasgow-imrie"], ["gold-copd", "gold-copd"], ["gir", "gir"], ["go-far", "go-far"], ["grogan-attr", "grogan-attr"], ["gelf", "gelf"], ["gupta-pneumonia", "gupta-pneumonia"], ["gupta-resp-failure", "gupta-resp-failure"], ["gwtg-hf", "gwtg-hf"], ["h2fpef", "h2fpef"], ["hacor", "hacor"], ["ham-a", "ham-a"], ["haps", "haps"], ["has-bled", "has-bled"], ["hcm-risk-scd", "hcm-risk-scd"], ["heads-ed", "heads-ed"], ["hear", "hear"], ["heart-score", "heart-score"], ["heaven", "heaven"], ["hemorr2hages", "hemorr2hages"], ["herdoo2", "herdoo2"], ["esmo-hereditary-crc", "esmo-hereditary-crc"], ["hestia", "hestia"], ["hfa-icos-anthracycline", "hfa-icos-anthracycline"], ["hfa-icos-raf-mek", "hfa-icos-raf-mek"], ["hfa-icos-her2", "hfa-icos-her2"], ["hfa-icos-cml", "hfa-icos-cml"], ["hfa-icos-myeloma", "hfa-icos-myeloma"], ["hfa-icos-vegf", "hfa-icos-vegf"], ["hep-score", "hep-score"], ["hiri-msm", "hiri-msm"], ["rasp", "rasp"], ["ho-index", "ho-index"], ["homa-ir", "homa-ir"], ["pf-ratio", "pf-ratio"], ["hospital-score", "hospital-score"], ["hark", "hark"], ["hits", "hits"], ["hypoglycemia-risk", "hypoglycemia-risk"], ["hope-ecls", "hope-ecls"], ["ideal-body-weight", "ideal-body-weight"], ["imcd", "imcd"], ["imdc-heng", "imdc-heng"], ["irae-diabetes", "irae-diabetes"], ["irae-hypothyroidism", "irae-hypothyroidism"], ["irae-colitis", "irae-colitis"], ["irae-hepatitis", "irae-hepatitis"], ["irae-pneumonitis", "irae-pneumonitis"], ["irae-nephritis", "irae-nephritis"], ["immunization-schedule", "immunization-schedule"], ["impede-vte", "impede-vte"], ["improve-bleeding", "improve-bleeding"], ["i-see", "i-see"], ["itas2010", "itas2010"], ["paxlovid", "paxlovid"], ["infant-scalp-score", "infant-scalp-score"], ["acute-leukemia-workup", "acute-leukemia-workup"], ["insulin-sensitivity", "insulin-sensitivity"], ["interchest", "interchest"], ["icc-pmf", "icc-pmf"], ["sm-icc", "sm-icc"], ["idf-dar", "idf-dar"], ["igan-prediction", "igan-prediction"], ["iota-simple", "iota-simple"], ["ips-e", "ips-e"], ["ipsm", "ipsm"], ["iwg2-alzheimer", "iwg2-alzheimer"], ["ischemic-stroke-collection", "ischemic-stroke-collection"], ["isth-dic", "isth-dic"], ["isth-bat", "isth-bat"], ["jones-arf", "jones-arf"], ["karnofsky", "karnofsky"], ["katz-adl", "katz-adl"], ["kawasaki", "kawasaki"], ["khorana", "khorana"], ["kegfr", "kegfr"], ["kings-college", "kings-college"], ["kruis", "kruis"], ["lace-index", "lace-index"], ["lansky", "lansky"], ["leiden-ua", "leiden-ua"], ["licurse", "licurse"], ["lights-criteria", "lights-criteria"], ["lille", "lille"], ["lrinec", "lrinec"], ["lips", "lips"], ["macocha", "macocha"], ["maddrey", "maddrey"], ["maintenance-fluids", "maintenance-fluids"], ["mdi", "mdi"], ["must", "must"], ["malt-ipi", "malt-ipi"], ["asymptomatic-bacteriuria", "asymptomatic-bacteriuria"], ["cholesterol-management", "cholesterol-management"], ["small-renal-masses", "small-renal-masses"], ["manning", "manning"], ["marburg", "marburg"], ["martin-ldl", "martin-ldl"], ["mascc", "mascc"], ["maps", "maps"], ["mayo-uc", "mayo-uc"], ["aua-localized-prostate", "aua-localized-prostate"], ["aua-mibc", "aua-mibc"], ["mdrd-gfr", "mdrd-gfr"], ["map", "map"], ["mrc-icu", "mrc-icu"], ["mehran", "mehran"], ["mekhail-motzer", "mekhail-motzer"], ["meld-na-optn", "meld-na-optn"], ["meld", "meld"], ["meld-na", "meld-na"], ["mskcc-recurrence", "mskcc-recurrence"], ["mentzer", "mentzer"], ["menza", "menza"], ["mets-ir", "mets-ir"], ["michigan-picc", "michigan-picc"], ["midas", "midas"], ["mtoq-4", "mtoq-4"], ["milan", "milan"], ["mmrc", "mmrc"], ["mapi", "mapi"], ["mbig", "mbig"], ["mews", "mews"], ["mfis", "mfis"], ["mgps", "mgps"], ["mnihss", "mnihss"], ["mrs", "mrs"], ["mrs-9q", "mrs-9q"], ["mrecist", "mrecist"], ["msofa", "msofa"], ["modified-sgarbossa", "modified-sgarbossa"], ["madrs", "madrs"], ["montreal-ibd", "montreal-ibd"], ["mdq", "mdq"], ["mme", "mme"], ["mulbsta", "mulbsta"], ["mm-diagnostic", "mm-diagnostic"], ["mm-iss", "mm-iss"], ["mm-response", "mm-response"], ["murray-lung", "murray-lung"], ["eau-mibc-metastatic", "eau-mibc-metastatic"], ["mars", "mars"], ["mipss70", "mipss70"], ["mgfa", "mgfa"], ["mysec-pm", "mysec-pm"], ["myxedema-coma", "myxedema-coma"], ["nafld-activity", "nafld-activity"], ["nafld-fibrosis", "nafld-fibrosis"], ["nccn-ipi", "nccn-ipi"], ["news", "news"], ["news2", "news2"], ["nrpe", "nrpe"], ["ndi", "ndi"], ["sgo-neoadjuvant-ovarian", "sgo-neoadjuvant-ovarian"], ["neuropathic-pain-scale", "neuropathic-pain-scale"], ["nlr", "nlr"], ["nyha", "nyha"], ["newsom", "newsom"], ["nexus-head-ct", "nexus-head-ct"], ["nincds-adrda", "nincds-adrda"], ["breast-ca-brain-mets", "breast-ca-brain-mets"], ["nivo-score", "nivo-score"], ["nvps", "nvps"], ["nhfs", "nhfs"], ["nri", "nri"], ["oakland", "oakland"], ["os-mrs", "os-mrs"], ["ovat", "ovat"], ["opiate-conversion", "opiate-conversion"], ["ort", "ort"], ["orbit", "orbit"], ["osiris", "osiris"], ["orai", "orai"], ["ost", "ost"], ["ottawa-ankle", "ottawa-ankle"], ["ottawa-copd", "ottawa-copd"], ["ottawa-hf", "ottawa-hf"], ["ottawa-knee", "ottawa-knee"], ["onls", "onls"], ["pack-years", "pack-years"], ["painad", "painad"], ["fistula-risk", "fistula-risk"], ["parkland", "parkland"], ["pas-ra", "pas-ra"], ["pas2-ra", "pas2-ra"], ["pecarn-febrile-infant", "pecarn-febrile-infant"], ["parc", "parc"], ["pars", "pars"], ["pass", "pass"], ["pfib-c", "pfib-c"], ["pgcs", "pgcs"], ["pram", "pram"], ["big-score", "big-score"], ["pucai", "pucai"], ["pedis", "pedis"], ["perc", "perc"], ["pascal", "pascal"], ["phenytoin-correction", "phenytoin-correction"], ["phoenix-sepsis", "phoenix-sepsis"], ["phq-9", "phq-9"], ["piro-cap", "piro-cap"], ["pittsburgh-knee", "pittsburgh-knee"], ["plasmic", "plasmic"], ["pcp-hf", "pcp-hf"], ["pancreatic-curable", "pancreatic-curable"], ["prevent", "prevent"], ["pawss", "pawss"], ["preset", "preset"], ["piama", "piama"], ["prevention-hepatitis-b-aga", "prevention-hepatitis-b-aga"], ["priest", "priest"], ["pc-ptsd-5", "pc-ptsd-5"], ["cvd-primary-prevention", "cvd-primary-prevention"], ["prognostic-index-crp-wbc", "prognostic-index-crp-wbc"], ["psi-port", "psi-port"], ["pasi", "pasi"], ["papi", "papi"], ["pesi", "pesi"], ["qsofa", "qsofa"], ["qcsi", "qcsi"], ["r-factor", "r-factor"], ["radiation-bed", "radiation-bed"], ["gbm-radiation", "gbm-radiation"], ["ranson", "ranson"], ["rcvs2", "rcvs2"], ["readmits", "readmits"], ["rebound-bilirubin", "rebound-bilirubin"], ["regiscar", "regiscar"], ["reid-colposcopic", "reid-colposcopic"], ["rfm", "rfm"], ["renal-nephrometry", "renal-nephrometry"], ["resect-90", "resect-90"], ["resp-ecmo", "resp-ecmo"], ["rdos", "rdos"], ["reveal-2", "reveal-2"], ["alsfrs-r", "alsfrs-r"], ["rcri", "rcri"], ["ribs", "ribs"], ["r-iss", "r-iss"], ["ort-oud", "ort-oud"], ["aih-score", "aih-score"], ["tokuhashi-revised", "tokuhashi-revised"], ["reynolds", "reynolds"], ["ribscore", "ribscore"], ["rifle", "rifle"], ["rmi-ovarian", "rmi-ovarian"], ["rse", "rse"], ["rockall", "rockall"], ["rockall-pre", "rockall-pre"], ["myeloma-bone-agents", "myeloma-bone-agents"], ["rome-ii-irritable-bowel-syndrome", "rome-ii-irritable-bowel-syndrome"], ["rome-iii-irritable-bowel-syndrome", "rome-iii-irritable-bowel-syndrome"], ["rome-iv-functional-heartburn", "rome-iv-functional-heartburn"], ["rome-iv-belching-disorders", "rome-iv-belching-disorders"], ["rome-iv-biliary-pain", "rome-iv-biliary-pain"], ["rome-iv-cannabinoid-hyperemesis-syndrome", "rome-iv-cannabinoid-hyperemesis-syndrome"], ["rome-iv-centrally-mediated-abdominal", "rome-iv-centrally-mediated-abdominal"], ["rome-iv-child-abdominal-migraine", "rome-iv-child-abdominal-migraine"], ["rome-iv-child-aerophagia", "rome-iv-child-aerophagia"], ["rome-iv-child-cyclic-vomiting", "rome-iv-child-cyclic-vomiting"], ["rome-iv-child-functional-abdominal", "rome-iv-child-functional-abdominal"], ["rome-iv-child-functional-constipation", "rome-iv-child-functional-constipation"], ["rome-iv-child-functional-dyspepsia", "rome-iv-child-functional-dyspepsia"], ["rome-iv-child-functional-nausea", "rome-iv-child-functional-nausea"], ["rome-iv-child-irritable-bowel", "rome-iv-child-irritable-bowel"], ["rome-iv-child-non-retentive", "rome-iv-child-non-retentive"], ["rome-iv-child-rumination-syndrome", "rome-iv-child-rumination-syndrome"], ["rome-iv-chronic-nausea-vomiting", "rome-iv-chronic-nausea-vomiting"], ["rome-iv-cyclic-vomiting-syndrome", "rome-iv-cyclic-vomiting-syndrome"], ["rome-iv-fecal-incontinence", "rome-iv-fecal-incontinence"], ["rome-iv-functional-abdominal-bloating", "rome-iv-functional-abdominal-bloating"], ["rome-iv-functional-anorectal-pain", "rome-iv-functional-anorectal-pain"], ["rome-iv-functional-biliary-sphincter", "rome-iv-functional-biliary-sphincter"], ["rome-iv-functional-chest-pain", "rome-iv-functional-chest-pain"], ["rome-iv-functional-constipation", "rome-iv-functional-constipation"], ["rome-iv-functional-defecation-disorders", "rome-iv-functional-defecation-disorders"], ["rome-iv-functional-diarrhea", "rome-iv-functional-diarrhea"], ["rome-iv-functional-dysphagia", "rome-iv-functional-dysphagia"], ["rome-iv-functional-gallbladder-disorder", "rome-iv-functional-gallbladder-disorder"], ["rome-iv-functional-pancreatic-sphincter", "rome-iv-functional-pancreatic-sphincter"], ["rome-iv-globus", "rome-iv-globus"], ["rome-iv-infant-colic", "rome-iv-infant-colic"], ["rome-iv-infant-dyschezia", "rome-iv-infant-dyschezia"], ["rome-iv-infant-functional-constipation", "rome-iv-infant-functional-constipation"], ["rome-iv-infant-functional-diarrhea", "rome-iv-infant-functional-diarrhea"], ["rome-iv-infant-regurgitation", "rome-iv-infant-regurgitation"], ["rome-iv-ibs", "rome-iv-ibs"], ["rome-iv-narcotic-bowel-syndrome", "rome-iv-narcotic-bowel-syndrome"], ["rome-iv-opioid-induced-constipation", "rome-iv-opioid-induced-constipation"], ["rome-iv-proctalgia-fugax", "rome-iv-proctalgia-fugax"], ["rome-iv-reflux-hypersensitivity", "rome-iv-reflux-hypersensitivity"], ["rome-iv-rumination-syndrome", "rome-iv-rumination-syndrome"], ["rome-iv-unspecified-functional-bowel", "rome-iv-unspecified-functional-bowel"], ["rome-v-functional-heartburn", "rome-v-functional-heartburn"], ["roth-score", "roth-score"], ["rhmp-30", "rhmp-30"], ["rox-index", "rox-index"], ["rule-of-7s-lyme", "rule-of-7s-lyme"], ["sampson-ldl", "sampson-ldl"], ["sf-syncope", "sf-syncope"], ["save-ecmo", "save-ecmo"], ["scorma", "scorma"], ["acp-breast-screening", "acp-breast-screening"], ["sic-score", "sic-score"], ["scarf", "scarf"], ["sofa-2", "sofa-2"], ["anion-gap", "anion-gap"], ["saag", "saag"], ["serum-osmolality", "serum-osmolality"], ["setscore", "setscore"], ["scap", "scap"], ["scorten", "scorten"], ["sex-shock", "sex-shock"], ["sgarbossa", "sgarbossa"], ["shanghai", "shanghai"], ["shock-index", "shock-index"], ["sipa", "sipa"], ["shorr", "shorr"], ["smast", "smast"], ["smast-g", "smast-g"], ["mfis-5", "mfis-5"], ["sickle-rbc-exchange", "sickle-rbc-exchange"], ["simon-broome", "simon-broome"], ["saps-3", "saps-3"], ["saps-ii", "saps-ii"], ["simplified-aih", "simplified-aih"], ["ses-cd", "ses-cd"], ["spesi", "spesi"], ["sirs-criteria", "sirs-criteria"], ["slicc-2012", "slicc-2012"], ["smart-cop", "smart-cop"], ["sodium-hyperglycemia", "sodium-hyperglycemia"], ["sodium-deficit", "sodium-deficit"], ["rema", "rema"], ["sins", "sins"], ["sf-ratio", "sf-ratio"], ["stanford-sleepiness", "stanford-sleepiness"], ["static-compliance", "static-compliance"], ["safe-score", "safe-score"], ["steroid-conversion", "steroid-conversion"], ["stone-score-ureteral", "stone-score-ureteral"], ["stool-osmotic-gap", "stool-osmotic-gap"], ["stop-bang", "stop-bang"], ["stumbl", "stumbl"], ["slics", "slics"], ["subtle-anterior-stemi", "subtle-anterior-stemi"], ["swede", "swede"], ["score2", "score2"], ["score2-diabetes", "score2-diabetes"], ["score2-op", "score2-op"], ["sledai-2k", "sledai-2k"], ["tnk-dosing", "tnk-dosing"], ["rehab-crafft", "rehab-crafft"], ["scoff", "scoff"], ["tdn-grade", "tdn-grade"], ["thrive", "thrive"], ["trip-cast", "trip-cast"], ["timi-stemi", "timi-stemi"], ["timi-nstemi", "timi-nstemi"], ["tisdale-qt", "tisdale-qt"], ["tg18-cholangitis", "tg18-cholangitis"], ["tg18-cholecystitis", "tg18-cholecystitis"], ["tonsillectomy-guideline", "tonsillectomy-guideline"], ["tsat", "tsat"], ["ttkg", "ttkg"], ["travis", "travis"], ["helicobacter-pylori-infection-acg", "helicobacter-pylori-infection-acg"], ["myeloma-treatment", "myeloma-treatment"], ["psa-treatment", "psa-treatment"], ["ra-treatment", "ra-treatment"], ["sclc-treatment", "sclc-treatment"], ["sulf-fast", "sulf-fast"], ["truelove-witts", "truelove-witts"], ["uiss", "uiss"], ["ukeld", "ukeld"], ["urine-protein-estimate", "urine-protein-estimate"], ["uro-urine-anion-gap", "uro-urine-anion-gap"], ["uro-urine-output", "uro-urine-output"], ["uas", "uas"], ["medped-fh", "medped-fh"], ["utah-covid", "utah-covid"], ["vbac-flamm", "vbac-flamm"], ["vexus", "vexus"], ["vaco", "vaco-636"], ["villalta", "villalta"], ["virsta", "virsta"], ["visual-acuity-snellen", "visual-acuity-snellen"], ["vte-bleed", "vte-bleed"], ["waist-hip-ratio", "waist-hip-ratio"], ["wells-dvt", "wells-dvt"], ["wells-pe", "wells-pe"], ["west-haven", "west-haven"], ["wexner", "wexner"], ["winters", "winters"], ["wat-1", "wat-1"], ["wast", "wast"], ["who-pv", "who-pv"], ["sm-who", "sm-who"], ["wound-closure", "wound-closure"]]) if (TOOL_INFO[id]) TOOL_INFO[`im-${to}`] = TOOL_INFO[id];
for (const [id, to] of [["acr-eular-gout", "acr-eular-gout"], ["duke-iscvid", "duke-iscvid"], ["2helps2b", "2helps2b"], ["4peps", "4peps"], ["4c-mortality", "4c-mortality"], ["4ts-hit", "4ts-hit"], ["aa-gradient", "aa-gradient"], ["ais-inhalation", "ais-inhalation"], ["abc-transfusion", "abc-transfusion"], ["abc-2", "abc-2"], ["abcd2", "abcd2"], ["alc", "alc"], ["anc", "anc"], ["aas", "aas"], ["arc-hbr", "arc-hbr"], ["acef-ii", "acef-ii"], ["acep-covid", "acep-covid"], ["acetaminophen-nac", "acetaminophen-nac"], ["acute-gout-rule", "acute-gout-rule"], ["ain-risk", "ain-risk"], ["ap-prediction", "ap-prediction"], ["thakar-arf", "thakar-arf"], ["adapt", "adapt"], ["ace-score", "ace-score"], ["age-adjusted-d-dimer", "age-adjusted-d-dimer"], ["aspects", "aspects"], ["aldrete", "aldrete"], ["altitude-perc", "altitude-perc"], ["alvarado", "alvarado"], ["antivenom-crofab", "antivenom-crofab"], ["add-rs", "add-rs"], ["apache-ii", "apache-ii"], ["apgar", "apgar"], ["air-score", "air-score"], ["abg-analyzer", "abg-analyzer"], ["ascod", "ascod"], ["atria-bleeding", "atria-bleeding"], ["atria-stroke", "atria-stroke"], ["atropine-dosing", "atropine-dosing"], ["bacterial-meningitis-score", "bacterial-meningitis-score"], ["bap-65", "bap-65"], ["bjh-dysphagia", "bjh-dysphagia"], ["bastion", "bastion"], ["bars", "bars"], ["benzo-conversion", "benzo-conversion"], ["berlin-ards", "berlin-ards"], ["bicarbonate-deficit", "bicarbonate-deficit"], ["bisap", "bisap"], ["bishop", "bishop"], ["blast-lung", "blast-lung"], ["rehab-bmi", "rehab-bmi"], ["bode", "bode"], ["boston-syncope", "boston-syncope"], ["bova", "bova"], ["bcrss", "bcrss"], ["bam", "bam"], ["baws", "baws"], ["brue", "brue"], ["brugada-vt", "brugada-vt"], ["bun-creatinine-ratio", "bun-creatinine-ratio"], ["bwps", "bwps"], ["cage", "cage"], ["cahp", "cahp"], ["calcium-correction", "calcium-correction"], ["caroc", "caroc"], ["canadian-cspine", "canadian-cspine"], ["canadian-ct-head", "canadian-ct-head"], ["canadian-syncope", "canadian-syncope"], ["canadian-tia", "canadian-tia"], ["fick-cardiac-output", "fick-cardiac-output"], ["cardiac-power-output", "cardiac-power-output"], ["cart", "cart"], ["catch", "catch"], ["centor-mcisaac", "centor-mcisaac"], ["chads-65", "chads-65"], ["chads2", "chads2"], ["chalice", "chalice"], ["cha2ds2-vasc", "cha2ds2-vasc"], ["child-pugh", "child-pugh"], ["chip-rule", "chip-rule"], ["cp-sss", "cp-sss"], ["ciwa-ar", "ciwa-ar"], ["ciwa-b", "ciwa-b"], ["acep-fever-under-2", "acep-fever-under-2"], ["c-ssrs", "c-ssrs"], ["cpes", "cpes"], ["c-diva", "c-diva"], ["cam-icu", "cam-icu"], ["ivt-contraindications", "ivt-contraindications"], ["copd-cat", "copd-cat"], ["capd", "capd"], ["qtc", "qtc"], ["rpi", "rpi"], ["chosen", "chosen"], ["covid-gram", "covid-gram"], ["cows", "cows"], ["crb-65", "crb-65"], ["cockcroft-gault", "cockcroft-gault"], ["cpot", "cpot"], ["acep-psych", "acep-psych"], ["acep-asymptomatic-bp", "acep-asymptomatic-bp"], ["acep-headache", "acep-headache"], ["acep-tia", "acep-tia"], ["acep-early-pregnancy", "acep-early-pregnancy"], ["acep-cap", "acep-cap"], ["acep-mild-tbi", "acep-mild-tbi"], ["acep-seizure", "acep-seizure"], ["crusade", "crusade"], ["curb-65", "curb-65"], ["comm", "comm"], ["danger-assessment", "danger-assessment"], ["dash-vte", "dash-vte"], ["decaf", "decaf"], ["dka-mpm", "dka-mpm"], ["diastolic-shock-index", "diastolic-shock-index"], ["digifab", "digifab"], ["dragon", "dragon"], ["dast-10", "dast-10"], ["drip", "drip"], ["dsm5-mdd", "dsm5-mdd"], ["duke-ie", "duke-ie"], ["eat-sleep-console", "eat-sleep-console"], ["esas-r", "esas-r"], ["egsys", "egsys"], ["egri", "egri"], ["edacs", "edacs"], ["ehmrg", "ehmrg"], ["ett-depth-tv", "ett-depth-tv"], ["eag", "eag"], ["ethanol-estimate", "ethanol-estimate"], ["peak-flow", "peak-flow"], ["euromacs-rhf", "euromacs-rhf"], ["face-drops", "face-drops"], ["feverpain", "feverpain"], ["fast-ed", "fast-ed"], ["fisher-sah", "fisher-sah"], ["fast-exam", "fast-exam"], ["flipi-24", "flipi-24"], ["fomepizole", "fomepizole"], ["vaco", "vaco"], ["forrest", "forrest"], ["four-score", "four-score"], ["fena", "fena"], ["feurea", "feurea"], ["fracture-index", "fracture-index"], ["framingham-hf", "framingham-hf"], ["framingham-hard-chd", "framingham-hard-chd"], ["free-water-deficit", "free-water-deficit"], ["func-score", "func-score"], ["garfield-af", "garfield-af"], ["gcs-pupils", "gcs-pupils"], ["geneva-revised", "geneva-revised"], ["gahs", "gahs"], ["gcs", "gcs"], ["gmaws", "gmaws"], ["glasgow-blatchford", "glasgow-blatchford"], ["gold-copd", "gold-copd"], ["go-far", "go-far"], ["grace", "grace"], ["ham-d", "ham-d"], ["has-bled", "has-bled"], ["hat-score", "hat-score"], ["hcm-risk-scd", "hcm-risk-scd"], ["heads-ed", "heads-ed"], ["hear", "hear"], ["heart-pathway", "heart-pathway"], ["heart-score", "heart-score"], ["heaven", "heaven"], ["hemorr2hages", "hemorr2hages"], ["herdoo2", "herdoo2"], ["hestia", "hestia"], ["hiet", "hiet"], ["hints", "hints"], ["he-macs", "he-macs"], ["hep-score", "hep-score"], ["hiri-msm", "hiri-msm"], ["rasp", "rasp"], ["homa-ir", "homa-ir"], ["pf-ratio", "pf-ratio"], ["hospital-score", "hospital-score"], ["hark", "hark"], ["hunt-hess", "hunt-hess"], ["hits", "hits"], ["hypoglycemia-risk", "hypoglycemia-risk"], ["hope-ecls", "hope-ecls"], ["ideal-body-weight", "ideal-body-weight"], ["impact-tbi", "impact-tbi"], ["impede-vte", "impede-vte"], ["improve-bleeding", "improve-bleeding"], ["improve-vte", "improve-vte"], ["improvedd", "improvedd"], ["i-see", "i-see"], ["paxlovid", "paxlovid"], ["infant-scalp-score", "infant-scalp-score"], ["ie-mortality", "ie-mortality"], ["iss", "iss"], ["ich-score", "ich-score"], ["isth-bat", "isth-bat"], ["iv-drip-rate", "iv-drip-rate"], ["jones-arf", "jones-arf"], ["katz-adl", "katz-adl"], ["killip", "killip"], ["kings-college", "kings-college"], ["kocher", "kocher"], ["lace-index", "lace-index"], ["lights-criteria", "lights-criteria"], ["local-anesthetic-dose", "local-anesthetic-dose"], ["lams", "lams"], ["lrinec", "lrinec"], ["lips", "lips"], ["maddrey", "maddrey"], ["maintenance-fluids", "maintenance-fluids"], ["must", "must"], ["acute-pancreatitis-acg", "acute-pancreatitis-acg"], ["mess", "mess"], ["mascc", "mascc"], ["mcmahon", "mcmahon"], ["map", "map"], ["mskcc-recurrence", "mskcc-recurrence"], ["menza", "menza"], ["michigan-picc", "michigan-picc"], ["mmrc", "mmrc"], ["meld-combined", "meld-combined"], ["mbig", "mbig"], ["denver-bcvi", "denver-bcvi"], ["mews", "mews"], ["modified-fisher", "modified-fisher"], ["mallampati", "mallampati"], ["mnihss", "mnihss"], ["mrs", "mrs"], ["mrs-9q", "mrs-9q"], ["msofa", "msofa"], ["modified-sgarbossa", "modified-sgarbossa"], ["moca", "moca"], ["mme", "mme"], ["mulbsta", "mulbsta"], ["myxedema-coma", "myxedema-coma"], ["naloxone-drip", "naloxone-drip"], ["news", "news"], ["news2", "news2"], ["nedocs", "nedocs"], ["nlr", "nlr"], ["new-orleans-head", "new-orleans-head"], ["nyha", "nyha"], ["newsom", "newsom"], ["nexus-chest-ct", "nexus-chest-ct"], ["nexus-chest", "nexus-chest"], ["nexus-cspine", "nexus-cspine"], ["nexus-head-ct", "nexus-head-ct"], ["nihss", "nihss"], ["nhfs", "nhfs"], ["pneumonia-risk-score", "pneumonia-risk-score"], ["oakland", "oakland"], ["orbi", "orbi"], ["oesil", "oesil"], ["ovat", "ovat"], ["ort", "ort"], ["orbit", "orbit"], ["osiris", "osiris"], ["orai", "orai"], ["ost", "ost"], ["ottawa-ankle", "ottawa-ankle"], ["ottawa-copd", "ottawa-copd"], ["ottawa-hf", "ottawa-hf"], ["ottawa-knee", "ottawa-knee"], ["ottawa-sah", "ottawa-sah"], ["oxygenation-index", "oxygenation-index"], ["pack-years", "pack-years"], ["painad", "painad"], ["palchak", "palchak"], ["parkland", "parkland"], ["pecarn-cspine", "pecarn-cspine"], ["pecarn-head", "pecarn-head"], ["pecarn-iai", "pecarn-iai"], ["parc", "parc"], ["pas-appendicitis", "pas-appendicitis"], ["pediatric-asthma-score", "pediatric-asthma-score"], ["pass", "pass"], ["pews", "pews"], ["ett-size", "ett-size"], ["pgcs", "pgcs"], ["ins-outs", "ins-outs"], ["nexus-ii-peds", "nexus-ii-peds"], ["pednihss", "pednihss"], ["pram", "pram"], ["peds-sirs", "peds-sirs"], ["pedsrc", "pedsrc"], ["big-score", "big-score"], ["pts", "pts"], ["peld", "peld"], ["peld", "peld-314"], ["perc", "perc"], ["pascal", "pascal"], ["phases", "phases"], ["phenytoin-correction", "phenytoin-correction"], ["phoenix-sepsis", "phoenix-sepsis"], ["piro-cap", "piro-cap"], ["pittsburgh-knee", "pittsburgh-knee"], ["pre-score", "pre-score"], ["plasmic", "plasmic"], ["pompe-c", "pompe-c"], ["prevent", "prevent"], ["pawss", "pawss"], ["preset", "preset"], ["pregnancy-due-dates", "pregnancy-due-dates"], ["puqe", "puqe"], ["priest", "priest"], ["procedural-sedation-guideline", "procedural-sedation-guideline"], ["psi-port", "psi-port"], ["pesi", "pesi"], ["pe-sard", "pe-sard"], ["qsofa", "qsofa"], ["qcsi", "qcsi"], ["rads-inhalation", "rads-inhalation"], ["ranson", "ranson"], ["race-scale", "race-scale"], ["rems", "rems"], ["rapid-pleural", "rapid-pleural"], ["rsbi", "rsbi"], ["rcvs2", "rcvs2"], ["readmits", "readmits"], ["rosier", "rosier"], ["rip-patella", "rip-patella"], ["rfm", "rfm"], ["resect-90", "resect-90"], ["resp-ecmo", "resp-ecmo"], ["rdos", "rdos"], ["respiratory-score-asthma", "respiratory-score-asthma"], ["ribs", "ribs"], ["ort-oud", "ort-oud"], ["tokuhashi-revised", "tokuhashi-revised"], ["rts", "rts"], ["ribscore", "ribscore"], ["rass", "rass"], ["ripasa", "ripasa"], ["rse", "rse"], ["rochester", "rochester"], ["rockall", "rockall"], ["rockall-pre", "rockall-pre"], ["rose-syncope", "rose-syncope"], ["roth-score", "roth-score"], ["rhmp-30", "rhmp-30"], ["rox-index", "rox-index"], ["rule-of-7s-lyme", "rule-of-7s-lyme"], ["rule-of-nines", "rule-of-nines"], ["sf-syncope", "sf-syncope"], ["save-ecmo", "save-ecmo"], ["sich-score", "sich-score"], ["sedan", "sedan"], ["sic-score", "sic-score"], ["scarf", "scarf"], ["sofa", "sofa"], ["sofa-2", "sofa-2"], ["anion-gap", "anion-gap"], ["serum-osmolality", "serum-osmolality"], ["setscore", "setscore"], ["scap", "scap"], ["scorten", "scorten"], ["sex-shock", "sex-shock"], ["sgarbossa", "sgarbossa"], ["shanghai", "shanghai"], ["shapiro-rule", "shapiro-rule"], ["shock-index", "shock-index"], ["sipa", "sipa"], ["smast", "smast"], ["smast-g", "smast-g"], ["saps-3", "saps-3"], ["saps-ii", "saps-ii"], ["spesi", "spesi"], ["sirs-criteria", "sirs-criteria"], ["slicc-2012", "slicc-2012"], ["sodium-hyperglycemia", "sodium-hyperglycemia"], ["sodium-correction-rate", "sodium-correction-rate"], ["sins", "sins"], ["sf-ratio", "sf-ratio"], ["step-by-step", "step-by-step"], ["steroid-conversion", "steroid-conversion"], ["stone-score-ureteral", "stone-score-ureteral"], ["stumbl", "stumbl"], ["slics", "slics"], ["subtle-anterior-stemi", "subtle-anterior-stemi"], ["sudbury-vertigo", "sudbury-vertigo"], ["score2", "score2"], ["score2-diabetes", "score2-diabetes"], ["score2-op", "score2-op"], ["tash", "tash"], ["tnk-dosing", "tnk-dosing"], ["twist", "twist"], ["rehab-crafft", "rehab-crafft"], ["tdn-grade", "tdn-grade"], ["tlics", "tlics"], ["trip-cast", "trip-cast"], ["timi-stemi", "timi-stemi"], ["timi-nstemi", "timi-nstemi"], ["tisdale-qt", "tisdale-qt"], ["triss", "triss"], ["urine-protein-estimate", "urine-protein-estimate"], ["uro-urine-anion-gap", "uro-urine-anion-gap"], ["utah-covid", "utah-covid"], ["vancouver-chest-pain", "vancouver-chest-pain"], ["vbac-flamm", "vbac-flamm"], ["vexus", "vexus"], ["vaco", "vaco-434"], ["villalta", "villalta"], ["virsta", "virsta"], ["vte-bleed", "vte-bleed"], ["wells-dvt", "wells-dvt"], ["wells-pe", "wells-pe"], ["west-haven", "west-haven"], ["westley-croup", "westley-croup"], ["winters", "winters"], ["wisconsin-facial-ct", "wisconsin-facial-ct"], ["wat-1", "wat-1"], ["wast", "wast"], ["wound-closure", "wound-closure"], ["wifi", "wifi"], ["years-pe", "years-pe"]]) if (TOOL_INFO[id]) TOOL_INFO[`em-${to}`] = TOOL_INFO[id];
