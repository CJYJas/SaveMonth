/**
 * English strings — the source of truth for keys (I18N-02). A key missing
 * here is a compile error in every other language file.
 *
 * `meta.sensitiveReviewed` gates the `sensitive` section: while false, ALL
 * sensitive (legal/safety) strings fall back to English at runtime.
 */
export const en = {
  meta: {
    sensitiveReviewed: true,
  },
  common: {
    appName: "SafeMonth",
    previewBadge: "Preview, nothing saved",
    loading: "Loading…",
    cancel: "Cancel",
    close: "Close",
    confirm: "Confirm",
    remove: "Remove",
    clear: "Clear",
    apply: "Apply",
    none: "None",
    missing: "Missing",
    notSet: "Not set",
    month: "month",
    months: "months",
    monthsShort: "mo",
    languageLabel: "Language",
    betaLabel: "Beta",
    autoLanguageLabel: "Auto (match your input)",
    netLabel: "Net",
    outflowLabel: "Outflow",
    pGreenLabel: "P(green)",
    statusShortfall: "Shortfall",
    statusTight: "Tight",
    statusClear: "Clear",
    statusReady: "Ready",
    statusNotGreen: "Not green",
    statusGreen: "Green",
    statusAmber: "Amber",
    statusRed: "Red",
    sampleModeLabel: "Sample mode",
    liveModeLabel: "Live mode",
    copied: "Copied to clipboard.",
    intlLocale: "en-MY",
  },
  sensitive: {
    privacyLine:
      "We store your sign-in details. Plans and screenshots stay on your device; screenshots are sent to our AI provider to be read and are not saved by us.",
    proposalsNotAgreed:
      "These are proposals, not agreed arrangements — your issuer decides.",
    akpkLine:
      "Need more time than these options give? AKPK, set up by Bank Negara Malaysia, offers free credit counselling. Call 1800 88 2575 or visit www.akpk.org.my.",
    confirmCardWarning:
      "Check every field against your original statement before confirming. Wrong figures make the whole plan wrong.",
  },
  nav: {
    home: "Home",
    homeFull: "Add & check",
    homeDesc: "Speak, scan & check",
    overview: "Overview",
    overviewDesc: "12-month health",
    plans: "Plans",
    plansDesc: "Scan & active BNPL",
    advisor: "Ask AI",
    advisorDesc: "What-if & solver",
    behind: "Behind",
    behindFull: "I'm Behind",
    behindDesc: "Catch-up planner",
    wishlist: "Wishlist",
    wishlistDesc: "Plan up to 5 purchases",
    settings: "Settings",
    settingsDesc: "Setup & storage",
    redBadge: (n: number) => `${n} red`,
    primaryAria: "Primary navigation",
    mobileAria: "Mobile navigation",
  },
  header: {
    tagline: "Plans stay on your device. Every figure is verified by code.",
    sampleBadge: "Sample",
    liveBadge: "Live",
    checking: "Checking…",
    proxyConnected: "Proxy connected",
    proxyUnreachable: "Proxy unreachable",
    proxySample: "Sample mode (offline)",
    sampleTitle: "Offline Sample Mode: no login or network calls",
    sampleDesktop: "Sample · Offline",
    liveOkShort: "Live · OK",
    liveCheckingShort: "Live · ...",
    liveOffShort: "Live · Off",
    liveOkLong: "Live · /api/llm ready",
    liveCheckingLong: "Live · Checking /api/llm",
    liveOffLong: "Live · /api/llm unreachable",
    switchToDay: "Switch to Day theme",
    switchToNight: "Switch to Night theme",
    dayLabel: "Day",
    nightLabel: "Night",
    sampleToggleCompact: "Sample",
    sampleToggleFull: "Sample mode (no login)",
    liveToggleCompact: "Live",
    liveToggleFull: "Live mode",
    devAuthBadge: "Dev auth",
    signIn: "Sign in",
    accessModeAria: "Access mode",
  },
  app: {
    checkingSavedPlans: "Checking your saved local plans...",
    loadingLocalData: "Loading local data...",
    quickDemoSafetyNet: "Quick Demo Safety Net",
    sampleOfflineNote: "Sample mode runs offline without login or API keys.",
    saveError: "Could not save changes to local browser storage.",
    sampleTempBanner:
      "Sample mode: changes are temporary in memory and will not be saved unless you sign in.",
    signInToSaveNotice:
      "Sign in to save your budget and plans to this device.",
  },
  auth: {
    accessModeLabel: "Access Mode:",
    sampleWorksNoLogin: "Sample mode and all local features work without login.",
    liveNotConfiguredPrefix:
      "Live AI sign-in is not configured (VITE_CLERK_PUBLISHABLE_KEY unset). Local planning and IndexedDB storage continue without login.",
    sampleFooterText: "Sample mode works without login.",
    liveFooterText: "Sign in with Clerk for live AI quota.",
  },
  signIn: {
    title: "Sign in to SafeMonth",
    subtitle:
      "Sign in to run Live AI voice, screenshot, and advisor checks, or try offline Sample mode right away.",
    primaryCta: "Sign in",
    trySampleCta: "Try offline Sample mode",
    checkingSession: "Checking sign-in status…",
    footerNote:
      "Your plans and schedules stay on your device. Sign-in is used only for daily Live AI call quota.",
  },
  briefing: {
    ariaLabel: "Proactive cash-flow briefing",
    samplePersonaLabel: "Aisyah's plans",
    sampleModeBadge: "Sample data · Fictional persona",
    dismissLabel: "Dismiss",
    ctaShortfall: "Check a fix",
    ctaTight: "See what stacks up",
    ctaClear: "Check a purchase",
    ctaEmpty: "Add your first plan",
    wishlistCta: "Plan my wishlist",
    headlineShortfall: (n: number, month: string) =>
      `${n} shortfall month${n > 1 ? "s" : ""} ahead — ${month} dips below RM 0.00.`,
    headlineTight: (n: number, month: string) =>
      `${n} tight month${n > 1 ? "s" : ""} ahead — ${month} dips below your buffer.`,
    headlineClear: (freeFrom: string | null) =>
      freeFrom
        ? `Your 12-month cash flow stays safe — instalments clear from ${freeFrom}.`
        : "All 12 months stay safe above your target buffer.",
    headlineEmpty: () =>
      "Welcome — add an active instalment plan or test a purchase below.",
    peakStackLine: (
      month: string,
      planCount: number,
      outflow: string,
      share: string,
    ) =>
      `Peak stack in ${month}: ${planCount} plans (${outflow}, ${share} of income).`,
    instalmentFreeLine: (month: string) => `Instalment-free from ${month}.`,
  },
  batch: {
    sectionTitle: "Detected existing plans",
    sectionSubtitle:
      "Review flagged defaults before saving to your 12-month schedule.",
    batchStartPrompt: "Do all of these start this month?",
    confirmStartYesPrefix: "Yes — start all in ",
    nextMonthOption: (month: string) => `Next month (${month})`,
    confirmAll: "Confirm all",
    confirmOne: "Confirm",
    flaggedBadge: "Needs check",
    missingBadge: "Missing",
    resolvedBadge: "Ready",
    flaggedHint: "Confirm or edit flagged fields before saving all.",
    truncatedNotice: (n: number) =>
      `Kept the first 6 items; ${n} extra ${n === 1 ? "item was" : "items were"} not read.`,
    separatedPurchaseNotice: (name: string) =>
      `${name || "Your new purchase"} is checked separately below as a what-if and not mixed into saved plans.`,
    emptyBatch:
      "No plans or purchases were read. Try naming a plan amount and months left.",
    monthlySuffix: "/mo",
    monthlyLabel: "Monthly",
    termLabel: "Term",
    monthsLeft: (n: number) => `${n} month${n === 1 ? "" : "s"} left`,
    startsIn: (month: string) => `Starts ${month}`,
    samplePrompt:
      "SPayLater RM90 left 3 months, Atome RM150 left 5 months, Grab RM80 left 2 months",
    samplePromptLabel: "Try batch voice",
    combinedPreviewLabel: "Combined 12-month plan outflow",
    month1PlansLabel: (formatted: string) => `Month 1 plans: ${formatted}`,
  },
  screenshots: {
    sectionTitle: "Screenshot batch",
    selectButton: "Screenshots (up to 4)",
    quotaNotice: (n: number, max: number) =>
      `${n} screenshot${n === 1 ? "" : "s"} queued · uses up to ${max} AI vision checks (max 4 images, 3 checks each).`,
    truncatedNotice: (n: number) =>
      `Kept the first 4 screenshots; ${n} extra ${n === 1 ? "image was" : "images were"} not queued.`,
    statusReading: "Reading…",
    statusDone: "Done",
    statusNeedsQuestion: "Needs a question",
    statusNotAPlan: "not a plan",
    statusFailed: "Failed",
    duplicateBadge: "Possible duplicate",
    duplicateHintBatch: (label: string) =>
      `Matches ${label} earlier in this batch — remove duplicate before confirming all.`,
    duplicateHintExisting: (name: string) =>
      `Matches saved plan "${name}" — remove duplicate before confirming all.`,
    clearAll: "Clear all",
    questionHeading: "Quick check before saving",
    answerPlaceholder: "Type a value or tap a chip",
    sampleMultiLabel: "Try 3 app screenshots",
    planLabel: "Plan",
    monthlyLabel: "Monthly",
    remainingLabel: "Remaining",
    firstDueLabel: "First due",
    combinedPreviewLabel: "Combined 12-month preview",
  },
  verdict: {
    headlineSafe: "All 12 months stay safe",
    headlineTight: (n: number) => `${n} tight month${n === 1 ? "" : "s"}`,
    headlineRed: (n: number) => `${n} shortfall month${n === 1 ? "" : "s"}`,
    fixIt: "Fix it",
    monthHeading: "12-month detail",
    beforeLabel: "Before",
    afterLabel: "After",
    rangeLabel: "Range",
    changedMonthsSummary: "Changed months summary",
    beforeAndAfter: (n: number) =>
      `Before & After (${n} changed month${n > 1 ? "s" : ""})`,
    totalCommitments: (formatted: string) => `Total commitments: ${formatted}`,
    shortfallDropPrompt: (n: number) =>
      `${n} month${n > 1 ? "s" : ""} drop into shortfall. Check verified timing or instalment spreads?`,
    findingFixes: "Finding verified fixes...",
    verifiedFixOptions: "Verified Fix Options",
    draftRestructuringLetter: "Draft restructuring letter",
    fixOptionsAria: "Fix options",
    noVerifiedFix:
      "No verified fix removes all red months without creating a new red month.",
    applyFix: "Apply Fix",
    applyingFixBtn: "Applying…",
    fixAppliedBadge: "Applied",
    fixAppliedBanner: (label: string, changedMonths: number) =>
      `Applied: ${label} (${changedMonths} month${changedMonths === 1 ? "" : "s"} updated).`,
    undoFixBtn: "Undo",
    undoingFixBtn: "Undoing…",
    applyVerifyFailed:
      "Could not verify this fix against the engine. Nothing was applied.",
    applySignInRequired:
      "Sign in to save applied changes in Live mode, or switch to Sample mode.",
    applySaveFailed:
      "Could not save the applied fix. Your previous plans were kept.",
    seeMonthByMonth: (n: number) => `See month by month (${n} months)`,
    howThisWasChecked: "How this was checked",
    verifiedTemplateEngine: "Verified engine template • Checked by the engine",
    verifiedCoreEngine: "Verified against @safemonth/core integer-sen engine",
    toolCallsSuffix: (n: number) => ` (${n} tool calls)`,
    whatIfPreviewBadge: "What-If Preview, nothing saved",
    assumptionsFlagged: (list: string) => `Assumptions flagged: ${list}`,
    counterfactualHeading: "Room & counterfactuals",
    mostFitsInMonth: (monthName: string, amount: string) =>
      `The most that fits in ${monthName} is ${amount}.`,
    lessSpendingMakesGreen: (amount: string, monthName: string) =>
      `${amount} less spending in ${monthName} makes it green.`,
  },
  settings: {
    languageHeading: "Language",
    languageHint:
      "Used for the interface and AI explanations. Beta languages may be less polished.",
    letterLanguageHeading: "Letter language",
    letterLanguageHint:
      "Language for drafted letters. Your bank may only accept English or Bahasa Melayu.",
    bankNoteZhTa:
      "Note: many banks only accept letters in English or Bahasa Melayu.",
    setupHeading: "Your setup",
    proxyHeading: "AI Proxy & Access Status",
    demoHeading: "Demo Rehearsal (Offline Sample Mode)",
    demoSubtitle: "Runs the full flow without login or network calls.",
    storageHeading: "Storage",
    sampleStorageBlocked:
      "Saving to device storage is disabled in Sample mode or while signed out. Sign in to persist plans.",
    loadFixtureF: "Load Full Fixture F",
    loadSampleSetup: "Load Sample Setup",
    evalSlide: "Eval slide",
    showEvalSlide: "Show Eval Slide",
    hideEvalSlide: "Hide Eval Slide",
    evalDialogAria: "Evaluation Summary",
    evalBanner: "Benchmark & Safety Report",
    closeEvalSlide: "Close Eval Slide",
    okBadge: "OK",
    sampleOfflineNotice:
      "Offline Sample mode runs deterministic local demos with zero network calls or API keys.",
    proxyConnectedNotice:
      "Connected to /api/llm proxy. Live requests route server-side to ILMU.",
    proxyCheckingNotice: "Checking /api/llm proxy reachability...",
    proxyUnreachableNotice:
      "Could not reach /api/llm right now. Ensure `pnpm dev` is running.",
    clerkMissingNotice:
      "Clerk sign-in is not configured (VITE_CLERK_PUBLISHABLE_KEY unset). Sample mode works locally without login.",
  },
  home: {
    addCheckTitle: "Add & check",
    subtitle:
      "Speak, type, or drop a screenshot — SafeMonth checks your 12-month cash flow immediately.",
    missedPaymentLink: "Missed a payment?",
    manualNoticeTitle: "Type it instead",
    whatIfTitle: "What if I buy…",
    micLabel: "Speak instead",
    micUnsupported: "Voice input is not available here — type instead.",
    micUnsupportedLang: (lang: string) =>
      `Voice input for ${lang} is not verified yet — type instead.`,
    incomeLabel: "Monthly Income:",
    fixedLabel: "Fixed Costs:",
    bufferLabel: "Buffer:",
    startLabel: "Start",
    editBudget: "Edit budget",
    incomeInputLabel: "Monthly Income (RM)",
    fixedInputLabel: "Fixed Costs (RM)",
    bufferInputLabel: "Buffer (RM)",
    startInputLabel: "Start Month",
    saveBudget: "Save Budget",
    budgetCheckErr: "Check budget values.",
    inputLabel:
      "Speak, type a purchase or instalment plan, or drop a screenshot",
    inputPlaceholder:
      "Speak, type (e.g. 4000 ringgit laptop for 1 year), or drop screenshots...",
    checkBtn: "Check",
    checkingBtn: "Checking...",
    inputEmptyErr: "Speak, type a plan/purchase, or drop screenshots first.",
    liveAiUnavailableErr:
      "Live AI is unavailable right now. Switch to Sample mode or sign in.",
    parseFailedErr: "Could not parse that input. Try editing fields below.",
    fixLiveUnavailableErr:
      "Switch to Sample mode or sign in for Live mode to run Fix it.",
    fixCheckErr:
      "Could not check fixes right now. Your schedule is unchanged.",
    tryLabel: "Try:",
    stageListening: "Stage 1/3: Listening to your voice (ASR)...",
    stageTranscribing: "Stage 1/3: Transcribing audio (ILMU ASR)...",
    stageReadingVision: "Stage 2/3: Reading screenshots (ILMU Vision)...",
    stageReadingGlm: "Stage 2/3: Parsing intent & figures (GLM)...",
    stageCheckingEngine: "Stage 3/3: Checking 12-month math (Core Engine)...",
    setBudgetBanner: "Save your inline budget above to calculate all 12 months.",
    setBudgetBtn: "Set Budget",
    seeMonthByMonth: "See month by month",
    waitingSetup: "Waiting for your monthly setup above.",
    allCoreNote: "All figures come deterministically from `@safemonth/core`.",
    openOverview: "Open full Overview",
    liveDraftTitle: "Live Draft",
    purchasePreviewSub: "Purchase preview — nothing is saved to your plans.",
    clarifySub: "Clarify whether this is a new purchase or existing plan.",
    itemLabel: "Item",
    amountLabel: "Amount",
    methodTermLabel: "Method & Term",
    cashLabel: "Cash",
    monthsLabel: (n: number) => `${n} months`,
    instalmentUnknown: "Instalment (? months)",
    startMonthLabel: "Start Month",
    flaggedTag: "(flagged)",
    flaggedDefaults: (list: string) => `Flagged defaults: ${list}`,
    answerForAria: (field: string) => `Answer for ${field}`,
    typeOtherValue: "Or type another value",
    quickDraftTitle: "Quick Draft & Guidance",
    quickDraftGuidance:
      "Ask about any upcoming purchase in English, Bahasa Melayu, or Manglish, or upload a BNPL screenshot. Missing required fields appear as one-tap chips here — nothing is saved without your explicit confirmation.",
    savedPlanNotice: (name: string) =>
      `Saved plan "${name}" to your schedule.`,
    savedBatchNotice: (n: number) =>
      `Saved ${n} plan${n === 1 ? "" : "s"} to your schedule.`,
    baselineNoSetup:
      "Set your Monthly Income, Fixed Costs, and Buffer above to preview your 12-month cash flow.",
    baselinePurchaseRed: (n: number, month: string, net: string) =>
      `This purchase pushes ${n} month${n > 1 ? "s" : ""} into shortfall — earliest is ${month} at ${net}.`,
    baselineRed: (n: number, month: string, net: string) =>
      `${n} month${n > 1 ? "s" : ""} currently fall below your buffer — earliest shortfall is ${month} (${net}).`,
    baselinePurchaseTight: (n: number) =>
      `Fits without a red month, with ${n} tight amber month${n > 1 ? "s" : ""}.`,
    baselineTight: (n: number) =>
      `No red months right now; ${n} month${n > 1 ? "s" : ""} are tight (above zero, below buffer).`,
    baselinePurchaseSafe:
      "Safe impact: all 12 months remain green above your target buffer.",
    baselineSafe:
      "Healthy baseline: all 12 months stay green above your target buffer.",
    removeItemAria: (label: string) => `Remove ${label}`,
  },
  dashboard: {
    safeMonths: "Safe Months",
    emptyRatio: "— / 12",
    waitingSetup: "Waiting for monthly setup",
    totalCommitments: "Total Commitments",
    noActiveOutlook: "No active outlook calculated",
    nextShortfall: "Next Shortfall",
    notSetYet: "Not set yet",
    configureSetupFirst: "Configure your monthly setup first",
    jomTitle: "Jom check your 12-month cash flow",
    jomSubtitle:
      "Apply your monthly income and fixed costs in Settings — or load Sample Fixture F to explore right away offline.",
    openBudgetSetup: "Open Budget Setup",
    addPlansBtn: "Add Plans",
    previewBanner:
      "Previewing simulated what-if / fix schedule over your baseline.",
    backToBaseline: "Back to Baseline",
    statusSafeMonths: "Status · Safe Months",
    tightShortfallCounts: (amber: number, red: number) =>
      `${amber} tight · ${red} shortfall`,
    simulationConfidence: "Simulation Confidence",
    running: "Running...",
    lowestPct: (pct: number) => `${pct}% lowest`,
    pending: "Pending",
    avgPGreenNote: (pct: number) =>
      `${pct}% avg P(green) under 10% expense volatility`,
    monteCarloNote: "Monte Carlo probability (N=5,000)",
    windowOutflow: (formatted: string) => `12-month outflow: ${formatted}`,
    allAboveZero: "All 12 months stay above zero",
  },
  plansView: {
    tabAria: "Plans sections",
    scanOrPaste: "Scan or Paste",
    activePlansCount: (n: number) => `Active Plans (${n})`,
    switchedToManual: "Switched to manual plan form.",
  },
  planImport: {
    title: "Import Plan from Screenshot or Text",
    fallbackPrivacyLine:
      "We store your sign-in details. Plans and screenshots stay on your device; screenshots and audio are sent only to ILMU (never OpenRouter fallback), and when fallback is enabled text queries may route to ILMU or OpenRouter and are not saved by us.",
    screenshotLabel: "Plan Screenshot (optional)",
    pasteLabel: "Or Paste Plan Details (EN / BM)",
    pastePlaceholder: "e.g. Atome Phone RM500 x 6 due 15 Dis 2026",
    readingDetails: "Reading plan details carefully...",
    typeValuePlaceholder: "Or type the correct value",
    submitAnswer: "Submit Answer",
    readingBtn: "Reading Plan...",
    readWithAiBtn: "Read Plan with AI",
    loadSampleA: "Load Sample Plan A",
    loadSampleB: "Load Sample Plan B",
    errLiveUnavailable:
      "Live AI sign-in is unavailable right now. Switch to Sample mode or use the manual form below.",
    errApplySetup:
      "Apply your Monthly Setup first so extraction impact checks can evaluate your 12-month schedule.",
    errUploadOrPaste: "Upload a screenshot or paste plan text first.",
    errNotAuth:
      "Please sign in first to read plans with AI, or use the manual form below.",
    errQuota:
      "Daily AI call quota reached. You can continue adding plans with the manual form below.",
    errNotConfigured:
      "Live AI provider is not configured on the server yet. Please use the manual form below.",
    errCapNotVerified:
      "Live AI model capability is not verified yet. Please use Sample mode or the manual form below.",
    errParseUnsafe:
      "We could not verify all fields from that input safely. Please enter the plan manually below.",
    errGeneric:
      "Could not extract the plan automatically. Please use the manual form below.",
    partialPrefillNotice:
      "Extracted available details — please complete the highlighted missing fields below",
  },
  planForm: {
    title: "2. Instalment & BNPL Plans",
    subtitle: "Add each active instalment or BNPL plan.",
    nameLabel: "Plan Name",
    namePlaceholder: "e.g. Sample phone plan",
    monthlyLabel: "Monthly Amount (RM)",
    monthlyPlaceholder: "e.g. 600 or RM600",
    remainingLabel: "Remaining Instalments",
    remainingPlaceholder: "e.g. 4",
    firstDueLabel: "First Due Month",
    firstDuePlaceholder: "e.g. 2026-12",
    missingRequired: "Missing — required",
    addPlanBtn: "Add Plan",
    emptyNote:
      "No instalment plans added yet. Add one above or import a screenshot to factor it into your 12-month cushion.",
    checkPlanFeesBtn: "Check this plan's fees",
    planSummaryFrom: (amount: string, count: number, month: string) =>
      `${amount} × ${count} from ${month}`,
    detectedTotal: (amount: string) => `Detected total amount: ${amount}`,
    detectedProvider: (provider: string) => `Detected provider: ${provider}`,
    interpretedDueMonth: (month: string, notes: string) =>
      `Interpreted due month as ${month} (${notes}).`,
  },
  confirmCard: {
    title: "Confirm Extracted Plan",
    arithmeticMismatch: (errors: string) =>
      `Arithmetic mismatch detected: ${errors}.`,
    originalInput: "Original Input",
    screenshotAlt: "Uploaded plan screenshot",
    sourceSnippets: "Source snippets read:",
    extractedValues: "Extracted Values",
    confidenceLabel: (value: string) => `Confidence: ${value}`,
    uncalibrated: "uncalibrated",
    flaggedBadge: "Flagged",
    assumptionLabel: (notes: string) => `Assumption: ${notes}`,
    acceptFlagged: "Accept flagged value as shown",
    acknowledgeCheck: (label: string) => `Acknowledge flagged ${label} check`,
    notDetected: "Not detected",
    unresolvedWarning: (n: number) =>
      `${n} flagged field(s) must be edited or accepted before confirming.`,
    readyToAdd: "Ready to add to your confirmed plans.",
    enterManuallyInstead: "Enter Manually Instead",
    confirmAndAdd: "Confirm & Add Plan",
    totalAmountLabel: "Total Amount",
    totalInstalmentsLabel: "Total Instalments",
    outstandingLabel: "Outstanding Amount",
    placeName: "e.g. Phone BNPL",
    placeMonthly: "e.g. 500.00",
    placeRemaining: "e.g. 6",
    placeFirstDue: "e.g. 2026-12",
  },
  behind: {
    title: "I'm Behind — Catch-Up Planner",
    subtitleWithStart: (start: string) =>
      `Explore catch-up spreads across ${start}..+2 without pushing months into the red.`,
    subtitleDefault:
      "Explore catch-up spreads across the next 3 months without pushing months into the red.",
    safetyTailNote:
      "SafeMonth never estimates late fees or asks for account numbers or IDs.",
    overdueLabel: "Overdue amount (RM)",
    overduePlaceholder: "e.g. RM 1,000.00",
    lateCountLabel: "Instalments overdue (optional)",
    lateCountPlaceholder: "Optional count (e.g. 2)",
    issuerLabel: "Issuer / provider label (optional)",
    issuerPlaceholder: "e.g. Card Issuer Team",
    findOptionsBtn: "Find Catch-Up Options",
    sample1000Btn: "Sample RM1,000 Overdue",
    sample5000Btn: "Sample RM5,000 (Empty State)",
    emptyTitle: "No catch-up plan fits without a red month",
    emptyDesc: (months: string) =>
      `Across ${months} (cash, 3, 6, or 12 months), every catch-up schedule leaves at least one affected month below RM 0.00.`,
    proposalsTitle: (n: number) => `Proposed Catch-Up Options (${n})`,
    overduePrefix: (amount: string) => `Overdue: ${amount}`,
    cashBadge: "Cash",
    monthsBadge: (n: number) => `${n} months`,
    startPrefix: (month: string) => `Start ${month}`,
    lumpSumSuffix: (amount: string) => `${amount} lump sum`,
    instalmentLine: (amount: string, term: number) => `${amount}/mo × ${term}`,
    tightAmberLabel: "Tight (amber):",
    allGreenLabel: "All affected months stay green",
    previewBtn: "Preview",
    draftLetterBtn: "Draft Letter",
    letterCardTitle: "Catch-Up Request Letter",
    placeholdersNote:
      "Uses placeholders ([Your name], [Account number]). Review and edit before copying. SafeMonth never sends messages for you.",
    feeSummaryToggle:
      "Optional: Verify late-fee clause from T&Cs (never estimated)",
    termsAria: "Optional terms text for fee verification",
    termsPlaceholder:
      "Paste issuer T&C text if you want a verified fee quote cited...",
    scanTermsBtn: "Verify Fee Clause",
    scanningBtn: "Scanning...",
    letterAria: "Editable catch-up request letter",
    letterPlaceholder:
      "Select a catch-up proposal and click Draft Letter to generate a grounded template with placeholders...",
    copyDraftBtn: "Copy Edited Draft",
    errSetupFirst:
      "Apply your Monthly Setup in Settings first so SafeMonth can check your cash flow.",
    errInvalidOverdue:
      "Enter a valid positive overdue amount in RM (e.g. RM1,000 or 1000.00).",
    errInvalidLateCount:
      "Late instalments must be a whole positive number, or leave it blank.",
    errPasteTerms: "Paste T&C text first to check verified late-fee clauses.",
    errTermsAuth:
      "Switch to Sample mode or sign in for Live mode to scan T&Cs.",
    verifiedClauses: (n: number) => `Verified ${n} T&C clause(s).`,
    noVerifiedClauses:
      "No verified fee clause matched the pasted text; no late fee will be assumed.",
    scanTermsFailed:
      "Could not scan T&Cs right now; no late fee will be assumed.",
    authToDraft: "Switch to Sample mode or sign in for Live mode to draft.",
    draftedTemplateNote: "Generated from verified engine catch-up template.",
    draftedGroundedNote:
      "Grounded against verified schedule figures. Edit before copying.",
    draftFailed: "Could not draft the catch-up letter right now.",
  },
  fees: {
    title: "Terms Fee Flags",
    titleWithPlan: (planName: string) => `Terms Fee Flags — ${planName}`,
    proofNote:
      "Checks prove the text exists, not that the model understood it.",
    pastePrompt: "Paste your plan's Terms & Conditions text below",
    trySampleBtn: "Try sample T&C",
    termsAria: "Terms and conditions text",
    placeholder:
      "e.g. A late payment fee of RM10 applies if payment is received after the due date.",
    checkingBtn: "Checking clauses...",
    analyzeBtn: "Flag Fees in Terms",
    conditionLabel: "Condition:",
    rejectedNote: (n: number) =>
      `Rejected ${n} unverified fee claim(s) whose quote or figure did not match the pasted text.`,
    errAuth: "Switch to Sample mode or sign in for Live mode.",
    errEmpty: "Paste terms text first.",
    errAnalyze: "Could not analyze terms right now.",
  },
  drafter: {
    title: "Hardship / Restructuring Request Drafter",
    subtitle:
      "Review and edit the draft below before copying. SafeMonth never sends messages for you.",
    issuerPlaceholder: "Issuer name (optional)",
    draftingBtn: "Drafting...",
    draftBtn: "Draft Restructuring Letter",
    letterAria: "Editable restructuring letter draft",
    placeholder: "Your grounded draft will appear here for editing...",
    copyBtn: "Copy Edited Draft",
    errSetup: "Apply Monthly Setup first so schedule figures exist.",
    errAuth: "Switch to Sample mode or sign in for Live mode.",
    noteFallback:
      "Generated from deterministic engine template (ungrounded model output rejected).",
    noteGrounded:
      "Grounded against verified schedule figures. Edit before copying.",
    errDraft: "Could not generate draft right now.",
  },
  advisor: {
    previewUpdated: "Preview updated on your 12-month Outlook.",
    viewOutlookBtn: "View 12-Month Outlook",
  },
  whatIf: {
    title: "Ask a What-If",
    subtitle:
      "Ask about a purchase in English or Bahasa Malaysia. Every figure and month is verified by deterministic engine code.",
    inputAria: "What-if question",
    placeholder: "Can I buy a RM3,000 laptop in March?",
    checkingBtn: "Checking...",
    checkBtn: "Check Affordability",
    sampleLaptopBtn: "Run Sample Laptop What-If",
    runningSim: "Running what-if simulation...",
    shortfallSelected: (month: string) =>
      `Shortfall month selected: ${month}. Check safer timing or instalment spreads?`,
    redMonthPrompt:
      "Your 12-month schedule has at least one red month. Want to check safer timing or instalment spreads?",
    findingFixes: "Finding verified fixes...",
    errFixAuth:
      "Switch to Sample mode or sign in for Live mode to run Fix it.",
    errFixSetup: "Apply your Monthly Setup first.",
    errFixFailed: "Could not run Fix it right now. Your schedule is unchanged.",
    errAuth:
      "Live AI sign-in is unavailable right now. Switch to Sample mode or sign in with Clerk.",
    errSetup: "Apply your Monthly Setup first before asking a what-if.",
    errEmpty: "Enter a what-if question first.",
    errQuota:
      "Daily AI call quota reached. Your local schedule remains available.",
    errNotConfigured: "Live AI provider is not configured on the server yet.",
    errCapNotVerified:
      "Live AI model capability is not verified yet. Use Sample mode or run pnpm probe:ilmu.",
    errGeneric:
      "Could not complete the what-if check right now. Your baseline schedule is unchanged.",
  },
  solver: {
    title: "Constrained Option Search",
    subtitle:
      "Confirm parsed constraint chips before searching cash and 3/6/12-month instalment options across the 12-month window.",
    purchaseNameLabel: "Purchase Name",
    purchaseAmountLabel: "Purchase Amount (RM)",
    int3Label: "3-mo Total Interest (RM, optional)",
    int6Label: "6-mo Total Interest (RM, optional)",
    int12Label: "12-mo Total Interest (RM, optional)",
    constraintsAria: "Natural language constraints",
    constraintsPlaceholder:
      "e.g. no new instalments, keep RM200 spare, keep March under RM3,400",
    parsingBtn: "Parsing...",
    parseBtn: "Parse Constraints",
    solveBtn: "Confirm & Solve",
    removeConstraintAria: "Remove constraint",
    notUnderstoodLabel: "Not understood (not applied):",
    assumesZeroInt: "Assumes 0% interest (no instalment interest provided).",
    baselineRedWarning: (months: string) =>
      `Existing schedule already has red month(s) outside this purchase: ${months}.`,
    noFeasible:
      "No feasible option satisfies all confirmed constraints without a red affected month.",
    cashOnly: "Cash only (no new instalments)",
    protectSavings: (amount: string) =>
      `Keep at least ${amount} spare in affected months`,
    maxOutflow: (month: string, amount: string) =>
      `Max total outflow in ${month}: ${amount}`,
    maxTerm: (n: number) => `Max instalment term: ${n} months`,
    cashInMonth: (month: string) => `Cash in ${month}`,
    monthsFrom: (n: number, month: string) => `${n} months from ${month}`,
    cashBadge: "Cash",
    monthsShortBadge: (n: number) => `${n} mo`,
    feasible: "Feasible",
    totalCost: (amount: string) => `Total cost: ${amount}`,
    previewBtn: "Preview",
    errSetupParse: "Apply Monthly Setup before parsing constraints.",
    errAuthParse:
      "Switch to Sample mode or sign in for Live mode to parse natural-language constraints.",
    errParseFailed: "Could not parse constraints right now.",
    errSetupSolve: "Apply Monthly Setup first.",
    errNameRequired: "Purchase name is required.",
    errAmountRequired: "Enter a valid positive purchase amount in RM.",
    errInvalidInterest: (term: number) => `Invalid ${term}-month interest amount.`,
  },
  setupForm: {
    title: "1. Monthly Setup · Default Monthly Baseline",
    subtitle:
      "Enter monthly take-home income, fixed costs, and target safety buffer.",
    incomeLabel: "Monthly Income (RM)",
    incomePlaceholder: "e.g. 4000 or RM4,000.00",
    fixedLabel: "Fixed Expenses (RM)",
    fixedPlaceholder: "e.g. 2500",
    bufferLabel: "Safety Buffer (RM)",
    bufferPlaceholder: "e.g. 300",
    startMonthLabel: "Start Month",
    startMonthPlaceholder: "e.g. 2026-12",
    applyBtn: "Apply Setup",
    interpretedStartMonth: (month: string, notes: string) =>
      `Interpreted start month as ${month} (${notes}).`,
    overridesToggle: "Per-Month Adjustments (Optional)",
    overridesHint:
      "Leave any field empty to use your Default Monthly Baseline. Useful for bonus months, festive spending, or annual road tax and insurance.",
    overridesModifiedCount: (n: number) =>
      `${n} month${n === 1 ? "" : "s"} adjusted`,
    overridesMonthCol: "Month",
    overridesIncomeCol: "Income (RM)",
    overridesFixedCol: "Fixed Expenses (RM)",
    overridesBufferCol: "Safety Buffer (RM)",
    overridesResetRow: "Reset",
    overridesResetMonth: "Reset this month",
    overridesResetAll: "Reset all overrides",
    overridesSelectLabel: "Select month to adjust",
    overridesRemoveChipAria: (month: string) => `Clear adjustment for ${month}`,
    overridesModifiedBadge: "Custom",
    overridesErrInvalid: "Enter a non-negative RM amount or leave blank.",
    overridesSaveBtn: "Save Adjustments",
  },
  storage: {
    unlockTitle: "Unlock Local Data",
    unlockSubtitle:
      "Your setup and plans are encrypted on this device. Enter your passphrase to restore them, or clear local data to start over.",
    passphraseAria: "Passphrase",
    passphrasePlaceholder: "Enter passphrase",
    unlockBtn: "Unlock",
    clearBtn: "Clear My Data",
    deviceStorageLabel: "Device Storage:",
    savedAuto: "Saved automatically in IndexedDB on this browser.",
    encryptedOn: "Passphrase encryption enabled.",
    encryptedOff: "Passphrase encryption is optional.",
    disableEncBtn: "Disable Encryption",
    enableEncBtn: "Enable Optional Encryption",
    optPassAria: "Optional encryption passphrase",
    optPassPlaceholder: "Optional passphrase to encrypt local data",
  },
  schedule: {
    title: "3. 12-Month Cash-Flow View",
    subtitleBase: "All figures computed deterministically in integer sen.",
    subtitleMonteCarlo:
      "P(green) simulated in a Web Worker (10% expense volatility, N=5,000).",
    totalCommitments: "Total Plan Commitments",
    windowOutflow: "12-Month Outflow",
    gridAria: "12-month cash-flow tiles",
  },
  monthTile: {
    shortfallMonth: "Shortfall month",
    fixIt: "Fix it",
    roomLabel: "Room",
    roomTextPositive: (amount: string) => `Fits up to ${amount} extra cash`,
    roomTextShortfall: (amount: string) =>
      `No extra room · ${amount} below buffer`,
    roomTextZero: "At exact buffer · RM 0.00 extra room",
  },
  statusBadge: {
    green: "Safe · green",
    amber: "Tight · amber",
    red: "Shortfall · red",
  },
  fixTrace: {
    title: "Reasoning Trace",
    verifiedTemplate: "Verified engine template • Checked by the engine",
    verifiedCore: "Verified against core • Checked by the engine",
    verifiedFixes: "Verified Fixes",
    noVerifiedFix:
      "No verified fix removes all red months without creating a new red month.",
    checkedByEngineChip: "checked by the engine",
    totalCommitments: (amount: string) => `Total commitments: ${amount}`,
    applyFix: "Apply Fix",
    rejectedCandidates: "Rejected Candidates",
  },
  voice: {
    recordFailed: "Audio recording failed. Please type your query instead.",
    micUnavailable: "Microphone unavailable. Please type your query instead.",
    transcribeFailed:
      "Audio transcription failed. Please type your query instead.",
    pttTitle: "Push-to-talk voice input (English / Bahasa Malaysia)",
    stopVoiceAria: "Stop voice input",
    startVoiceAria: "Start voice input",
    stopListening: "Stop Listening",
    voiceInput: "Voice Input",
    transcribing: "Transcribing...",
    stopTranscribeIlmu: "Stop & Transcribe (ILMU)",
    recordIlmuAsr: "Record ILMU ASR",
  },
  errorBoundary: {
    title: "SafeMonth hit a display error",
    body: "No worries — your saved plans in IndexedDB were not touched. Reload or reset the view to continue.",
    resetBtn: "Reset View",
  },
  provenance: {
    heardByAsr: "Heard by ASR",
    readByGlm: "Read by GLM",
    readByVision: "Read by Vision",
    reasonedByGlm: "Reasoned by GLM",
    understoodByIlmu: "Understood by ILMU",
    plannedBySearch: (n: number) =>
      `Planned by search (${n} options examined)`,
    checkedByEngine: "Checked by the engine",
    sampleModeMock: "Sample mode (mock)",
    chainAria: "Verification chain",
    fallbackBadge: (provider: string, model: string) =>
      `Served by fallback (${provider} / ${model})`,
    ilmuBadge: (model: string, escalated: boolean) =>
      `Served by ILMU (${model}${escalated ? " • escalated" : ""})`,
    otherProviderBadge: (provider: string, model: string) =>
      `Served by ${provider} (${model})`,
  },
  wishlist: {
    title: "Wishlist Planner",
    subtitle:
      "Plan up to 5 purchases against your 12-month cash flow. Nothing is saved to your active plans.",
    inputLabel: "Speak or list items you want to buy",
    inputPlaceholder:
      "e.g. laptop RM3,000, phone RM2,000, trip RM1,500 in June, laptop is a must",
    parseBtn: "Parse Wishlist",
    parsingBtn: "Reading wishlist...",
    trySampleBtn: "Load Sample Wishlist",
    addItemBtn: "+ Add item",
    itemsHeading: (n: number) => `Items (${n}/5)`,
    emptyItems:
      "Add items below by hand or paste a wishlist above to see what fits cleanly.",
    itemNameLabel: "Item name",
    itemNamePlaceholder: "e.g. Laptop",
    amountLabel: "Amount (RM)",
    amountPlaceholder: "e.g. 3000",
    priorityLabel: "Priority (1 = highest)",
    requiredLabel: "Must buy (required)",
    earliestLabel: "Earliest month",
    latestLabel: "Latest month",
    anyMonthOption: "Any month in window",
    methodsLabel: "Payment methods",
    methodBoth: "Cash or instalment",
    methodCashOnly: "Cash only",
    methodInstalmentOnly: "Instalment only",
    termsLabel: "Instalment terms",
    interestLabel: "Interest by term (optional, RM)",
    interestPlaceholder: "e.g. 6:120",
    globalControlsHeading: "Global rules & constraints",
    safetyLabel: "Safety rule",
    safetyNoRed: "Keep every affected month at least tight",
    safetyStayGreen: "Keep every affected month green",
    constraintsLabel: "Optional constraints",
    optimiseBtn: "Plan Wishlist",
    optimisingBtn: "Planning in background worker...",
    workerProgress: "Examining feasible slots and instalment combinations...",
    truncatedBanner: "Best found within the search limit.",
    timelineHeading: "Planned timeline",
    noScheduled: "No items could be scheduled under the current rules.",
    placedCashLine: (name: string, monthName: string, amount: string) =>
      `${name}: Cash in ${monthName} (${amount})`,
    placedInstalmentLine: (
      name: string,
      term: number,
      monthName: string,
      partsText: string,
    ) => `${name}: ${term} months from ${monthName} (${partsText})`,
    skippedHeading: "Skipped items",
    reasonNoSlot: "No feasible month or instalment slot fits safely.",
    reasonConstraints: "Excluded by your active constraints.",
    closestMissLine: (amount: string, monthYear: string) =>
      `${amount} short in ${monthYear}`,
    copySummaryBtn: "Copy summary",
    notUnderstoodLabel: "Not understood / not read:",
    verdictInfeasible: "Could not fit all required items safely.",
    verdictOkAll: (n: number) =>
      `All ${n} item${n === 1 ? "" : "s"} fit cleanly in your 12-month schedule.`,
    verdictOkPartial: (placed: number, skipped: number) =>
      `${placed} item${placed === 1 ? "" : "s"} scheduled; ${skipped} skipped.`,
    errSetupRequired:
      "Set up your monthly income and fixed costs in Settings (or load Sample Fixture F) first.",
    errParseUnavailable:
      "Live AI is unavailable right now. Edit items below by hand or switch to Sample mode.",
    errParseFailed:
      "Could not parse wishlist right now. You can edit items manually below.",
    errOptimiserFailed:
      "Could not compute a valid verified plan for those inputs. Check item amounts and month ranges.",
    errAmountMissing: (label: string) =>
      `Enter a positive amount in RM for "${label}".`,
    summaryTitle: "SafeMonth Wishlist Summary (Preview, nothing saved)",
    counterfactualHeading: "Headroom & what keeps every month green",
    seeRoomByMonth: "See 12-month Room & schedule",
    clipboardUnavailable:
      "Clipboard copy is unavailable here; copy from the summary below.",
    addScheduledToPlansBtn: "Add Scheduled Items to Plans",
    addingScheduledToPlansBtn: "Adding to plans…",
    addedToPlansBtn: "Added to Plans",
    addedToPlansBadge: "Added to Plans",
    addedToPlansBanner: (n: number) =>
      `Added ${n} wishlist item${n === 1 ? "" : "s"} to your active plans — Overview updated.`,
    addPlansVerifyFailed:
      "Could not verify the scheduled items against your plan setup. Nothing was added.",
    addPlansSignInRequired:
      "Sign in to save wishlist items to your device plans. Nothing was added.",
    addPlansSaveFailed:
      "Could not save plans on this device. Nothing was added.",
  },
  firstRun: {
    basicsCardTitle: "One quick step: tell us your basics",
    basicsCardSubtitle:
      "We need your monthly take-home pay and fixed costs to calculate real room in integer sen. Leave safety cushion blank for RM 0 (No cushion).",
    incomeExamplePlaceholder: "e.g. RM 4,000",
    fixedExamplePlaceholder: "e.g. RM 2,500",
    bufferOptionalLabel: "Safety Cushion (RM, optional)",
    bufferExamplePlaceholder: "e.g. RM 300 (or blank for RM 0)",
    incomeHelp: "Monthly take-home salary",
    fixedHelp: "Rent, bills, groceries, fuel",
    bufferHelp: "Leave blank for No cushion (RM 0)",
    noCushionLabel: "No cushion",
    saveBasicsBtn: "Save basics & show result",
    errIncomeRequired: "Enter monthly take-home income above RM 0.",
    errFixedRequired: "Enter fixed monthly costs (RM 0 or above).",
    errBufferInvalid: "Enter a non-negative cushion amount or leave blank.",
    errMonthInvalid: "Enter start month in YYYY-MM format (e.g. 2026-12).",
    pendingBatchReady: (n: number) =>
      `We have your ${n} plan${n === 1 ? "" : "s"} ready. Add your basics to see your year.`,
    pendingDraftReady: (name: string) =>
      `We have your draft${name ? ` (${name})` : ""} ready. Add your basics to see your year.`,
    pendingWishlistReady: (n: number) =>
      `We have your ${n} wishlist item${n === 1 ? "" : "s"} ready. Add your basics to plan them.`,
    checklistTitle: "Get started",
    checklistProgress: (done: number, total: number) => `${done} of ${total}`,
    stepBasicsLabel: "Your basics",
    stepBasicsCta: "Add your basics",
    stepPlansLabel: "Add your plans",
    stepPlansCta: "Add your plans",
    stepOverviewLabel: "See your year",
    stepOverviewCta: "See your year",
    stepDoneBadge: "Done",
    reopenChecklistBtn: "Show Get Started Checklist",
    welcomeTitle: "Welcome to SafeMonth",
    welcomeLine1:
      "SafeMonth checks BNPL and instalment plans against your real 12-month cash flow — everything stays on your device.",
    welcomeLine2:
      "Start by entering your monthly basics, speaking or pasting a plan, or trying offline Sample mode with preloaded figures.",
    welcomeTrySampleBtn: "Try Sample mode",
    welcomeLoadSampleBtn: "Load Sample data",
    welcomeDismissBtn: "Dismiss",
    noActivePlansMsg:
      "No active plans yet — add or scan your first BNPL/instalment plan to track its impact.",
    noActivePlansCta: "Add a plan",
    overviewEmptyTitle: "12-Month Overview",
    overviewEmptyDesc:
      "See which months are clear, tight, or in shortfall once your monthly basics are saved.",
    plansEmptyDesc:
      "Scan screenshots, dictate, or type your active BNPL and instalment plans to review before saving.",
    advisorEmptyDesc:
      "Ask if a new purchase fits safely, test constraints, or find verified ways to clear red months.",
    wishlistEmptyDesc:
      "Plan up to 5 upcoming purchases against your 12-month headroom without touching saved plans.",
    behindEmptyDesc:
      "If a payment is overdue, compute safe catch-up options and draft a calm request letter.",
    settingsEmptyDesc:
      "Configure your monthly basics, per-month adjustments, language, and optional local encryption.",
  },
  help: {
    buttonAria: (title: string) => `Page help: ${title}`,
    closeBtn: "Close help",
    neededLabel: "Needed first:",
    homeTitle: "Add & check",
    homeBody:
      "Speak, type, or drop screenshots to preview a new purchase or add active instalment plans.",
    homeNeeded:
      "Your monthly basics (income & fixed costs) to compute a live 12-month verdict.",
    overviewTitle: "Overview",
    overviewBody:
      "Shows your 12-month cash-flow status, headroom per month, and shortfall warnings.",
    overviewNeeded:
      "Monthly basics (income & fixed costs); active plans are optional.",
    plansTitle: "Plans",
    plansBody:
      "Import screenshots or enter active BNPL/instalment commitments manually.",
    plansNeeded:
      "Plan details (monthly amount, remaining instalments, first due month); basics enable schedule impact.",
    advisorTitle: "Ask AI",
    advisorBody:
      "Ask what-if purchase questions, find verified fixes for red months, or filter slots with constraints.",
    advisorNeeded: "Monthly basics saved first.",
    wishlistTitle: "Wishlist",
    wishlistBody:
      "Schedule up to 5 purchases safely over 12 months before optionally committing them to Plans.",
    wishlistNeeded: "Monthly basics saved first.",
    behindTitle: "I'm Behind",
    behindBody:
      "Calculate realistic catch-up schedules for overdue amounts, check T&C fees, and draft a bank letter.",
    behindNeeded: "Monthly basics plus the overdue amount.",
    settingsTitle: "Settings",
    settingsBody:
      "Set your default monthly baseline, per-month adjustments, display language, and optional local encryption.",
    settingsNeeded:
      "Nothing required beforehand — start here or use Sample data.",
  },
  draft: {
    restoredBanner: "Restored your unfinished work from your last session.",
    discard: "Discard",
    dismissedNotice: "Draft discarded. Your saved plans and setup are unchanged.",
    saveErrorNotice:
      "Could not save your draft locally right now — your typing stays on screen until you refresh.",
    restoreErrorNotice:
      "Could not restore saved drafts — starting fresh with your saved plans.",
  },
} as const;

export type StringsTable = {
  [Section in keyof typeof en]: {
    [Key in keyof (typeof en)[Section]]: (typeof en)[Section][Key] extends (
      ...args: infer A
    ) => string
      ? (...args: A) => string
      : (typeof en)[Section][Key] extends string
        ? string
        : (typeof en)[Section][Key] extends boolean
          ? boolean
          : (typeof en)[Section][Key];
  };
};
export type TranslationKey = keyof StringsTable & string;
