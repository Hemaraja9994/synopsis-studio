/* Synopsis Studio — toolkit data: design picker, test picker, approval pathway, import mapping */

/* ---------- Study design picker (decision tree) ---------- */
const DESIGN_TREE = {
  start: { q: "What does your main research question ask?", opts: [
    ["How common is a condition, or what is a group like?", "R:cross"],
    ["Does an intervention or therapy work?", "rand"],
    ["Is a factor (exposure) linked to an outcome?", "assoc"],
    ["How accurate or reliable is a test, tool or measurement?", "acc"],
    ["I am building or validating a questionnaire or scale", "R:instrument"],
    ["What are people's experiences, views or reasons?", "R:qual"],
    ["What does all the published research say?", "R:sr"]
  ]},
  rand: { q: "Can you randomly allocate participants to the groups?", opts: [
    ["Yes, random allocation is possible", "R:rct"],
    ["No, I will compare existing groups or one group before and after", "R:quasi"]
  ]},
  assoc: { q: "How will you collect the exposure and outcome?", opts: [
    ["Start from people with and without the outcome (outcome is rare)", "R:cc"],
    ["Follow people with and without the exposure forward in time", "R:cohort"],
    ["Use existing hospital records", "R:retro"],
    ["Measure both at the same time point", "R:crossA"]
  ]},
  acc: { q: "Which describes your study best?", opts: [
    ["A new test compared with a reference (gold) standard", "R:dx"],
    ["Agreement between raters, or repeatability of a measurement", "R:rel"]
  ]}
};
const DESIGNS = {
  cross:{name:"Cross-sectional (descriptive) study",guide:"STROBE",ss:"Single proportion (prevalence) or single mean",pico:"prevalence",note:"Measures how common something is at one point in time. Cannot show cause and effect.",tests:"Proportion with 95% CI; chi-square or logistic regression for associated factors"},
  crossA:{name:"Analytical cross-sectional study",guide:"STROBE",ss:"Two proportions or correlation",pico:"association",note:"Exposure and outcome measured together, so the direction of the association is uncertain.",tests:"Chi-square, t-test / Mann–Whitney, correlation, logistic regression"},
  rct:{name:"Randomised controlled trial",guide:"CONSORT 2010 (protocol: SPIRIT 2013)",ss:"Two means or two proportions, with power",pico:"intervention",note:"Register prospectively on CTRI before enrolling the first participant. Describe randomisation, allocation concealment and blinding.",tests:"Intention-to-treat; t-test / ANCOVA or chi-square; report effect size with 95% CI"},
  quasi:{name:"Quasi-experimental study (pre–post or non-randomised comparison)",guide:"TREND",ss:"Paired means (pre–post) or two means",pico:"intervention",note:"Health interventions on human participants usually also need CTRI registration. State how you will limit confounding.",tests:"Paired t-test / Wilcoxon; ANCOVA adjusting for baseline"},
  cc:{name:"Case-control study",guide:"STROBE",ss:"Two proportions (exposure in cases vs controls) or odds ratio",pico:"association",note:"Define cases and controls clearly; match on key confounders if needed.",tests:"Chi-square; odds ratio with 95% CI; conditional logistic regression if matched"},
  cohort:{name:"Prospective cohort study",guide:"STROBE",ss:"Two proportions (incidence) or events-per-variable rule",pico:"prognosis",note:"Plan follow-up schedule and how you will reduce loss to follow-up.",tests:"Relative risk; Kaplan–Meier, log-rank; Cox regression"},
  retro:{name:"Retrospective record-based cohort",guide:"RECORD (extension of STROBE)",ss:"Two proportions or events-per-variable rule",pico:"association",note:"Ethics committee may grant a consent waiver for anonymised records; ask early.",tests:"Chi-square; logistic regression; adjusted OR with 95% CI"},
  dx:{name:"Diagnostic accuracy study",guide:"STARD 2015",ss:"Buderer's formula (sensitivity and specificity)",pico:"diagnostic",note:"Name the reference standard and keep assessors blinded to the other test's result.",tests:"Sensitivity, specificity, PPV, NPV, likelihood ratios with 95% CI; ROC curve"},
  rel:{name:"Reliability / agreement study",guide:"GRRAS",ss:"ICC-based sample size (e.g., Walter, Eliasziw & Donner, 1998)",pico:"diagnostic",note:"State raters, training, blinding and the interval between repeated measurements.",tests:"ICC (two-way model), Bland–Altman limits of agreement, Cohen's kappa for categories"},
  instrument:{name:"Instrument development and validation study",guide:"COSMIN",ss:"Commonly 5–10 participants per item for factor analysis; justify",pico:"prevalence",note:"Phases: item generation → expert content validation → pilot → reliability and validity testing. Translation needs forward–backward translation.",tests:"Content validity index (CVI), Cronbach's alpha, test–retest ICC, factor analysis"},
  qual:{name:"Qualitative study (interviews / focus groups)",guide:"COREQ or SRQR",ss:"Purposive sampling until data saturation; state an expected range",pico:"qualitative",note:"Describe the interview guide, recording, transcription, translation and who codes the data.",tests:"Thematic analysis (e.g., Braun & Clarke); software such as NVivo or manual coding"},
  sr:{name:"Systematic review (with or without meta-analysis)",guide:"PRISMA 2020",ss:"Not applicable; define eligibility criteria",pico:"intervention",note:"Register the protocol on PROSPERO before screening. Usually exempt from full ethics review; check with your SRB.",tests:"Risk-of-bias tools (RoB 2, ROBINS-I, QUADAS-2); pooled estimates with heterogeneity (I²)"}
};

/* ---------- Statistical test picker ---------- */
const TEST_AIMS = [
  ["compare","Compare groups"],["relate","Relationship between two variables"],
  ["agree","Agreement / reliability"],["predict","Predict an outcome"],["describe","Describe a sample"]
];
const TEST_OUTCOMES = [["norm","Continuous, normally distributed"],["skew","Continuous skewed, or ordinal (scores, grades)"],["cat","Categorical (yes/no, groups)"]];
const TEST_GROUPS = [["2i","Two independent groups"],["2p","Two related measurements (same people)"],["3i","Three or more independent groups"],["3p","Three or more related measurements"]];
const TESTS = {
  compare:{
    norm:{"2i":"Independent samples t-test","2p":"Paired t-test","3i":"One-way ANOVA with post hoc test (e.g., Tukey)","3p":"Repeated-measures ANOVA"},
    skew:{"2i":"Mann–Whitney U test","2p":"Wilcoxon signed-rank test","3i":"Kruskal–Wallis test with Dunn's post hoc","3p":"Friedman test"},
    cat:{"2i":"Chi-square test (Fisher's exact if any expected count <5)","2p":"McNemar test","3i":"Chi-square test (r × c table)","3p":"Cochran's Q test"}
  },
  relate:{norm:"Pearson correlation coefficient (r)",skew:"Spearman rank correlation (rho)",cat:"Chi-square test with phi or Cramér's V"},
  agree:{norm:"Intraclass correlation coefficient (ICC) and Bland–Altman limits of agreement",skew:"ICC (or Kendall's W) and Bland–Altman plot",cat:"Cohen's kappa (weighted kappa for ordinal categories)"},
  predict:{norm:"Multiple linear regression",skew:"Multiple linear regression on transformed data, or ordinal logistic regression",cat:"Binary logistic regression (Kaplan–Meier and Cox regression for time-to-event outcomes)"},
  describe:{norm:"Mean ± SD with 95% CI",skew:"Median (IQR)",cat:"Frequency and percentage, n (%), with 95% CI"}
};

/* ---------- Objective builder verbs ---------- */
const OBJ_VERBS = ["estimate","compare","determine","assess","evaluate","correlate","identify","measure","describe","explore"];

/* ---------- Idea-to-approval pathway (generic; follow your institution's SOP) ---------- */
const PATHWAY = [
  {k:"idea",t:"Idea and literature search",d:"Narrow the topic with your guide. Search PubMed and Google Scholar; note the gap.",out:"One-line research question"},
  {k:"pico",t:"Frame the question",d:"Write PICO / PEO, choose the design and primary outcome.",out:"Design and outcome fixed"},
  {k:"draft",t:"Write the synopsis",d:"Introduction, objectives, methods, sample size, analysis plan, ethics, timeline.",out:"Draft approved by guide"},
  {k:"dept",t:"Departmental review",d:"Present to the department or HOD; revise as advised.",out:"Department endorsement"},
  {k:"srb",t:"Scientific Review Board",d:"Submit in the SRB format with plagiarism report and annexures. Address all queries in writing.",out:"SRB clearance"},
  {k:"yec",t:"Institutional Ethics Committee (YEC)",d:"Submit protocol, PIS and ICF in English and local language, CRF, investigator CVs and GCP certificates.",out:"Ethics approval letter"},
  {k:"ctri",t:"CTRI registration (if interventional)",d:"Register the trial on ctri.nic.in before enrolling the first participant.",out:"CTRI number"},
  {k:"data",t:"Start data collection",d:"Only after every approval above. Keep consent forms and the CRF secure.",out:"Recruitment begins"}
];

/* ---------- Import: keywords that identify a section heading ---------- */
const SECTION_KEYS = [
  ["refs",/^(references?|bibliography|works cited)\b/i],
  ["annex",/^(annexure|annexures|appendix|appendices|consent form|informed consent form|participant information sheet|proforma|case record form)\b/i],
  ["need",/^(need for (the )?study|rationale|justification|significance of (the )?study)\b/i],
  ["rq",/^(research question|pico|problem statement|statement of (the )?problem)\b/i],
  ["aims",/^(aims?( and objectives)?|objectives?( of (the )?study)?|primary objective|secondary objectives?)\b/i],
  ["hyp",/^(hypothes[ie]s|null hypothesis)\b/i],
  ["rol",/^(review of (the )?literature|literature review|related studies)\b/i],
  ["stats",/^(statistical analysis|data analysis|statistical methods|plan of analysis)\b/i],
  ["ethics",/^(ethical considerations?|ethics|ethical issues)\b/i],
  ["timeline",/^(timeline|time frame|time schedule|gantt chart|work plan|plan of work)\b/i],
  ["budget",/^(budget|funding|financial (support|implications)|cost)\b/i],
  ["method",/^(materials? (and|&) methods?|methodology|methods?|study design|research design|study setting|study population|inclusion criteria|exclusion criteria|sample size|sampling|procedure|data collection|tools?)\b/i],
  ["intro",/^(introduction|background)\b/i],
  ["title",/^(title( of (the )?(study|synopsis))?|topic)\b/i]
];
