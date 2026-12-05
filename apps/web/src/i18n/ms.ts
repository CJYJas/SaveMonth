import type { StringsTable } from "./en";

/**
 * Bahasa Melayu — full language (sensitive section reviewed).
 */
export const ms: StringsTable = {
  meta: {
    sensitiveReviewed: true,
  },
  common: {
    appName: "SafeMonth",
    previewBadge: "Pratonton, tiada apa-apa disimpan",
    loading: "Memuatkan…",
    cancel: "Batal",
    close: "Tutup",
    confirm: "Sahkan",
    remove: "Buang",
    clear: "Kosongkan",
    apply: "Gunakan",
    none: "Tiada",
    missing: "Tiada",
    notSet: "Belum ditetapkan",
    month: "bulan",
    months: "bulan",
    monthsShort: "bln",
    languageLabel: "Bahasa",
    betaLabel: "Beta",
    autoLanguageLabel: "Auto (ikut input anda)",
    netLabel: "Baki",
    outflowLabel: "Perbelanjaan",
    pGreenLabel: "P(hijau)",
    statusShortfall: "Kekurangan",
    statusTight: "Ketat",
    statusClear: "Aman",
    statusReady: "Sedia",
    statusNotGreen: "Bukan hijau",
    statusGreen: "Hijau",
    statusAmber: "Ambar",
    statusRed: "Merah",
    sampleModeLabel: "Mod sampel",
    liveModeLabel: "Mod langsung",
    copied: "Disalin ke papan keratan.",
    intlLocale: "ms-MY",
  },
  sensitive: {
    privacyLine:
      "Kami menyimpan butiran log masuk anda. Rancangan dan tangkapan skrin kekal pada peranti anda; tangkapan skrin dihantar kepada penyedia AI kami untuk dibaca dan tidak disimpan oleh kami.",
    proposalsNotAgreed:
      "Ini cadangan, bukan persetujuan yang dimuktamadkan — pengeluar anda yang memutuskan.",
    akpkLine:
      "Perlukan lebih masa daripada pilihan ini? AKPK, yang ditubuhkan oleh Bank Negara Malaysia, menawarkan kaunseling kredit percuma. Hubungi 1800 88 2575 atau layari www.akpk.org.my.",
    confirmCardWarning:
      "Semak setiap medan dengan penyata asal anda sebelum mengesahkan. Angka yang salah menjadikan seluruh rancangan salah.",
  },
  nav: {
    home: "Utama",
    homeFull: "Tambah & semak",
    homeDesc: "Sebut, imbas & semak",
    overview: "Ringkasan",
    overviewDesc: "Kesihatan 12 bulan",
    plans: "Rancangan",
    plansDesc: "Imbas & BNPL aktif",
    advisor: "Tanya AI",
    advisorDesc: "What-if & penyelesai",
    behind: "Tertunggak",
    behindFull: "Saya Tertunggak",
    behindDesc: "Perancang kejar bayaran",
    wishlist: "Senarai Hajat",
    wishlistDesc: "Rancang sehingga 5 pembelian",
    settings: "Tetapan",
    settingsDesc: "Persediaan & storan",
    redBadge: (n) => `${n} merah`,
    primaryAria: "Navigasi utama",
    mobileAria: "Navigasi mudah alih",
  },
  header: {
    tagline: "Rancangan kekal pada peranti anda. Setiap angka disahkan oleh kod.",
    sampleBadge: "Sampel",
    liveBadge: "Langsung",
    checking: "Menyemak…",
    proxyConnected: "Sambungan proxi berjaya",
    proxyUnreachable: "Proxi tidak dapat dihubungi",
    proxySample: "Mod sampel (luar talian)",
    sampleTitle: "Mod Sampel Luar Talian: tiada log masuk atau panggilan rangkaian",
    sampleDesktop: "Sampel · Luar Talian",
    liveOkShort: "Langsung · OK",
    liveCheckingShort: "Langsung · ...",
    liveOffShort: "Langsung · Tiada",
    liveOkLong: "Langsung · /api/llm sedia",
    liveCheckingLong: "Langsung · Menyemak /api/llm",
    liveOffLong: "Langsung · /api/llm gagal",
    switchToDay: "Tukar ke tema Siang",
    switchToNight: "Tukar ke tema Malam",
    dayLabel: "Siang",
    nightLabel: "Malam",
    sampleToggleCompact: "Sampel",
    sampleToggleFull: "Mod sampel (tanpa log masuk)",
    liveToggleCompact: "Langsung",
    liveToggleFull: "Mod langsung",
    devAuthBadge: "Dev auth",
    signIn: "Log masuk",
    accessModeAria: "Mod akses",
  },
  app: {
    checkingSavedPlans: "Menyemak rancangan tempatan anda...",
    loadingLocalData: "Memuatkan data tempatan...",
    quickDemoSafetyNet: "Jaring Keselamatan Demo Pantas",
    sampleOfflineNote: "Mod sampel berjalan luar talian tanpa log masuk atau kunci API.",
    saveError: "Tidak dapat menyimpan perubahan ke storan pelayar tempatan.",
    sampleTempBanner:
      "Mod sampel: perubahan bersifat sementara dalam memori dan tidak akan disimpan melainkan anda log masuk.",
    signInToSaveNotice:
      "Log masuk untuk menyimpan bajet dan rancangan anda ke peranti ini.",
  },
  auth: {
    accessModeLabel: "Mod Akses:",
    sampleWorksNoLogin:
      "Mod sampel dan semua ciri tempatan berfungsi tanpa log masuk.",
    liveNotConfiguredPrefix:
      "Log masuk AI Langsung belum dikonfigurasikan (VITE_CLERK_PUBLISHABLE_KEY tiada). Perancangan tempatan dan storan IndexedDB diteruskan tanpa log masuk.",
    sampleFooterText: "Mod sampel berfungsi tanpa log masuk.",
    liveFooterText: "Log masuk dengan Clerk untuk kuota AI langsung.",
  },
  signIn: {
    title: "Log masuk ke SafeMonth",
    subtitle:
      "Log masuk untuk menggunakan pembaca suara, tangkap layar, dan penasihat AI Langsung, atau cuba Mod Sampel luar talian serta-merta.",
    primaryCta: "Log masuk",
    trySampleCta: "Cuba Mod Sampel luar talian",
    checkingSession: "Menyemak status log masuk…",
    footerNote:
      "Rancangan dan jadual kekal di peranti anda. Log masuk hanya digunakan untuk kuota panggilan AI Langsung harian.",
  },
  briefing: {
    ariaLabel: "Taklimat proaktif aliran tunai",
    samplePersonaLabel: "Rancangan Aisyah",
    sampleModeBadge: "Data sampel · Watak rekaan",
    dismissLabel: "Tutup",
    ctaShortfall: "Semak pembetulan",
    ctaTight: "Lihat apa yang bertindan",
    ctaClear: "Semak pembelian",
    ctaEmpty: "Tambah rancangan pertama anda",
    wishlistCta: "Rancang senarai hajat",
    headlineShortfall: (n, month) =>
      `${n} bulan kekurangan akan datang — ${month} jatuh di bawah RM 0.00.`,
    headlineTight: (n, month) =>
      `${n} bulan ketat akan datang — ${month} jatuh di bawah penampan anda.`,
    headlineClear: (freeFrom) =>
      freeFrom
        ? `Aliran tunai 12 bulan anda kekal aman — ansuran selesai pada ${freeFrom}.`
        : "Kesemua 12 bulan kekal aman di atas penampan sasaran anda.",
    headlineEmpty: () =>
      "Selamat datang — tambah rancangan ansuran aktif atau uji pembelian di bawah.",
    peakStackLine: (month, planCount, outflow, share) =>
      `Tindanan tertinggi pada ${month}: ${planCount} rancangan (${outflow}, ${share} daripada pendapatan).`,
    instalmentFreeLine: (month) => `Bebas ansuran mulai ${month}.`,
  },
  batch: {
    sectionTitle: "Rancangan sedia ada dikesan",
    sectionSubtitle:
      "Semak nilai lalai yang ditandai sebelum menyimpan ke jadual 12 bulan anda.",
    batchStartPrompt: "Adakah semua ini bermula bulan ini?",
    confirmStartYesPrefix: "Ya — mulakan semua pada ",
    nextMonthOption: (month) => `Bulan depan (${month})`,
    confirmAll: "Sahkan semua",
    confirmOne: "Sahkan",
    flaggedBadge: "Perlu semakan",
    missingBadge: "Tiada",
    resolvedBadge: "Sedia",
    flaggedHint: "Sahkan atau edit medan yang ditandai sebelum menyimpan semua.",
    truncatedNotice: (n) =>
      `Enam item pertama disimpan; ${n} item tambahan tidak dibaca.`,
    separatedPurchaseNotice: (name) =>
      `${name || "Pembelian baharu anda"} disemak berasingan di bawah sebagai what-if dan tidak digabungkan ke dalam rancangan tersimpan.`,
    emptyBatch:
      "Tiada rancangan atau pembelian dibaca. Cuba nyatakan jumlah rancangan dan bulan yang tinggal.",
    monthlySuffix: "/bln",
    monthlyLabel: "Bulanan",
    termLabel: "Tempoh",
    monthsLeft: (n) => `${n} bulan lagi`,
    startsIn: (month) => `Mula ${month}`,
    samplePrompt:
      "SPayLater RM90 tinggal 3 bulan, Atome RM150 tinggal 5 bulan, Grab RM80 tinggal 2 bulan",
    samplePromptLabel: "Cuba suara berkelompok",
    combinedPreviewLabel: "Aliran keluar 12 bulan gabungan",
    month1PlansLabel: (formatted) => `Rancangan bulan 1: ${formatted}`,
  },
  screenshots: {
    sectionTitle: "Kelompok tangkapan skrin",
    selectButton: "Tangkapan skrin (maks 4)",
    quotaNotice: (n, max) =>
      `${n} tangkapan skrin dalam barisan · menggunakan sehingga ${max} semakan penglihatan AI (maks 4 imej, 3 semakan setiap satu).`,
    truncatedNotice: (n) =>
      `Empat tangkapan skrin pertama disimpan; ${n} imej tambahan tidak dimasukkan.`,
    statusReading: "Membaca…",
    statusDone: "Selesai",
    statusNeedsQuestion: "Perlu soalan",
    statusNotAPlan: "bukan rancangan",
    statusFailed: "Gagal",
    duplicateBadge: "Kemungkinan pendua",
    duplicateHintBatch: (label) =>
      `Padan dengan ${label} lebih awal dalam kelompok ini — buang pendua sebelum mengesahkan semua.`,
    duplicateHintExisting: (name) =>
      `Padan dengan rancangan tersimpan "${name}" — buang pendua sebelum mengesahkan semua.`,
    clearAll: "Buang semua",
    questionHeading: "Semakan pantas sebelum menyimpan",
    answerPlaceholder: "Taip nilai atau tekan cip",
    sampleMultiLabel: "Cuba 3 tangkapan skrin aplikasi",
    planLabel: "Rancangan",
    monthlyLabel: "Bulanan",
    remainingLabel: "Baki",
    firstDueLabel: "Mula bayar",
    combinedPreviewLabel: "Pratonton 12 bulan gabungan",
  },
  verdict: {
    headlineSafe: "Kesemua 12 bulan kekal aman",
    headlineTight: (n) => `${n} bulan ketat`,
    headlineRed: (n) => `${n} bulan kekurangan`,
    fixIt: "Betulkan",
    monthHeading: "Butiran 12 bulan",
    beforeLabel: "Sebelum",
    afterLabel: "Selepas",
    rangeLabel: "Julat",
    changedMonthsSummary: "Ringkasan bulan yang berubah",
    beforeAndAfter: (n) => `Sebelum & Selepas (${n} bulan berubah)`,
    totalCommitments: (formatted) => `Jumlah komitmen: ${formatted}`,
    shortfallDropPrompt: (n) =>
      `${n} bulan jatuh ke kekurangan. Semak masa bayaran atau ansuran yang disahkan?`,
    findingFixes: "Mencari pembetulan yang disahkan...",
    verifiedFixOptions: "Pilihan Pembetulan Disahkan",
    draftRestructuringLetter: "Draf surat penjadualan semula",
    fixOptionsAria: "Pilihan pembetulan",
    noVerifiedFix:
      "Tiada pembetulan disahkan dapat membuang semua bulan merah tanpa mencipta bulan merah baharu.",
    applyFix: "Guna Pembetulan",
    applyingFixBtn: "Menggunakan…",
    fixAppliedBadge: "Digunakan",
    fixAppliedBanner: (label, changedMonths) =>
      `Digunakan: ${label} (${changedMonths} bulan dikemas kini).`,
    undoFixBtn: "Buat asal",
    undoingFixBtn: "Membuat asal…",
    applyVerifyFailed:
      "Tidak dapat mengesahkan pembetulan ini melalui enjin. Tiada apa digunakan.",
    applySignInRequired:
      "Log masuk untuk menyimpan perubahan dalam Mod Langsung, atau tukar ke Mod Sampel.",
    applySaveFailed:
      "Tidak dapat menyimpan pembetulan. Rancangan terdahulu dikekalkan.",
    seeMonthByMonth: (n) => `Lihat bulan demi bulan (${n} bulan)`,
    howThisWasChecked: "Bagaimana ini disemak",
    verifiedTemplateEngine: "Templat enjin disahkan • Disemak oleh enjin",
    verifiedCoreEngine: "Disahkan oleh enjin integer-sen @safemonth/core",
    toolCallsSuffix: (n) => ` (${n} panggilan alat)`,
    whatIfPreviewBadge: "Pratonton What-If, tiada disimpan",
    assumptionsFlagged: (list) => `Andaian ditandai: ${list}`,
    counterfactualHeading: "Ruang & perbandingan",
    mostFitsInMonth: (monthName, amount) =>
      `Paling banyak yang muat pada ${monthName} ialah ${amount}.`,
    lessSpendingMakesGreen: (amount, monthName) =>
      `Kurangkan perbelanjaan ${amount} pada ${monthName} menjadikannya hijau.`,
  },
  settings: {
    languageHeading: "Bahasa",
    languageHint:
      "Digunakan untuk antara muka dan penjelasan AI. Bahasa beta mungkin kurang kemas.",
    letterLanguageHeading: "Bahasa surat",
    letterLanguageHint:
      "Bahasa untuk surat draf. Bank anda mungkin hanya menerima Bahasa Inggeris atau Bahasa Melayu.",
    bankNoteZhTa:
      "Nota: kebanyakan bank hanya menerima surat dalam Bahasa Inggeris atau Bahasa Melayu.",
    setupHeading: "Persediaan anda",
    proxyHeading: "Proxi AI & Status Akses",
    demoHeading: "Latihan Demo (Mod Sampel Luar Talian)",
    demoSubtitle: "Menjalankan aliran penuh tanpa log masuk atau panggilan rangkaian.",
    storageHeading: "Storan",
    sampleStorageBlocked:
      "Penyimpanan ke peranti dilumpuhkan dalam Mod Sampel atau semasa log keluar. Log masuk untuk menyimpan rancangan.",
    loadFixtureF: "Muat Fixture F Penuh",
    loadSampleSetup: "Muat Persediaan Sampel",
    evalSlide: "Slaid eval",
    showEvalSlide: "Papar Slaid Eval",
    hideEvalSlide: "Sembunyi Slaid Eval",
    evalDialogAria: "Ringkasan Penilaian",
    evalBanner: "Laporan Penanda Aras & Keselamatan",
    closeEvalSlide: "Tutup Slaid Eval",
    okBadge: "OK",
    sampleOfflineNotice:
      "Mod Sampel luar talian menjalankan demo tempatan tanpa panggilan rangkaian atau kunci API.",
    proxyConnectedNotice:
      "Disambungkan ke proxi /api/llm. Permintaan langsung dihantar ke ILMU.",
    proxyCheckingNotice: "Menyemak capaian proxi /api/llm...",
    proxyUnreachableNotice:
      "Tidak dapat menghubungi /api/llm sekarang. Pastikan `pnpm dev` berjalan.",
    clerkMissingNotice:
      "Log masuk Clerk tidak dikonfigurasikan (VITE_CLERK_PUBLISHABLE_KEY tiada). Mod sampel berjalan tanpa log masuk.",
  },
  home: {
    addCheckTitle: "Tambah & semak",
    subtitle:
      "Sebut, taip atau muat naik tangkapan skrin — SafeMonth menyemak aliran tunai 12 bulan anda serta-merta.",
    missedPaymentLink: "Terlepas bayaran?",
    manualNoticeTitle: "Taip sahaja",
    whatIfTitle: "Bagaimana jika saya beli…",
    micLabel: "Gunakan suara",
    micUnsupported: "Input suara tidak tersedia di sini — taip sahaja.",
    micUnsupportedLang: (lang) =>
      `Input suara untuk ${lang} belum disahkan — taip sahaja.`,
    incomeLabel: "Pendapatan Bulanan:",
    fixedLabel: "Kos Tetap:",
    bufferLabel: "Penampan:",
    startLabel: "Mula",
    editBudget: "Ubah bajet",
    incomeInputLabel: "Pendapatan Bulanan (RM)",
    fixedInputLabel: "Kos Tetap (RM)",
    bufferInputLabel: "Penampan (RM)",
    startInputLabel: "Bulan Mula",
    saveBudget: "Simpan Bajet",
    budgetCheckErr: "Semak nilai bajet anda.",
    inputLabel: "Sebut, taip pembelian atau pelan ansuran, atau muat naik gambar",
    inputPlaceholder:
      "Sebut, taip (cth. laptop 4000 ringgit bayar 1 tahun), atau letak gambar...",
    checkBtn: "Semak",
    checkingBtn: "Menyemak...",
    inputEmptyErr:
      "Sebut, taip pelan/pembelian, atau muat naik tangkapan skrin dahulu.",
    liveAiUnavailableErr:
      "AI langsung tidak tersedia sekarang. Tukar ke Mod Sampel atau log masuk.",
    parseFailedErr: "Tidak dapat membaca input itu. Cuba ubah medan di bawah.",
    fixLiveUnavailableErr:
      "Tukar ke Mod Sampel atau log masuk untuk jalankan Betulkan.",
    fixCheckErr:
      "Tidak dapat menyemak pembetulan sekarang. Jadual anda tidak berubah.",
    tryLabel: "Cuba:",
    stageListening: "Peringkat 1/3: Mendengar suara anda (ASR)...",
    stageTranscribing: "Peringkat 1/3: Menyalin audio (ILMU ASR)...",
    stageReadingVision: "Peringkat 2/3: Membaca tangkapan skrin (ILMU Vision)...",
    stageReadingGlm: "Peringkat 2/3: Mentafsir niat & angka (GLM)...",
    stageCheckingEngine: "Peringkat 3/3: Menyemak kiraan 12 bulan (Enjin)...",
    setBudgetBanner: "Simpan bajet anda di atas untuk mengira semua 12 bulan.",
    setBudgetBtn: "Tetapkan Bajet",
    seeMonthByMonth: "Lihat bulan demi bulan",
    waitingSetup: "Menunggu persediaan bulanan anda di atas.",
    allCoreNote: "Semua angka dikira secara deterministik oleh `@safemonth/core`.",
    openOverview: "Buka Ringkasan Penuh",
    liveDraftTitle: "Draf Langsung",
    purchasePreviewSub: "Pratonton pembelian — tiada apa-apa disimpan ke pelan anda.",
    clarifySub: "Jelaskan sama ada ini pembelian baharu atau pelan sedia ada.",
    itemLabel: "Item",
    amountLabel: "Jumlah",
    methodTermLabel: "Kaedah & Tempoh",
    cashLabel: "Tunai",
    monthsLabel: (n) => `${n} bulan`,
    instalmentUnknown: "Ansuran (? bulan)",
    startMonthLabel: "Bulan Mula",
    flaggedTag: "(ditandai)",
    flaggedDefaults: (list) => `Lalai ditandai: ${list}`,
    answerForAria: (field) => `Jawapan untuk ${field}`,
    typeOtherValue: "Atau taip nilai lain",
    quickDraftTitle: "Draf Pantas & Panduan",
    quickDraftGuidance:
      "Tanya tentang pembelian dalam Bahasa Inggeris, Bahasa Melayu atau Manglish, atau muat naik tangkapan skrin BNPL. Medan yang tiada muncul sebagai cip di sini — tiada apa-apa disimpan tanpa pengesahan anda.",
    savedPlanNotice: (name) => `Rancangan "${name}" disimpan ke jadual anda.`,
    savedBatchNotice: (n) => `${n} rancangan disimpan ke jadual anda.`,
    baselineNoSetup:
      "Tetapkan Pendapatan Bulanan, Kos Tetap, dan Penampan di atas untuk pratonton aliran tunai 12 bulan.",
    baselinePurchaseRed: (n, month, net) =>
      `Pembelian ini menolak ${n} bulan ke kekurangan — terawal pada ${month} (${net}).`,
    baselineRed: (n, month, net) =>
      `${n} bulan kini berada di bawah penampan — kekurangan terawal pada ${month} (${net}).`,
    baselinePurchaseTight: (n) =>
      `Muat tanpa bulan merah, dengan ${n} bulan ketat (ambar).`,
    baselineTight: (n) =>
      `Tiada bulan merah sekarang; ${n} bulan ketat (atas sifar, bawah penampan).`,
    baselinePurchaseSafe:
      "Kesan selamat: kesemua 12 bulan kekal hijau di atas penampan sasaran.",
    baselineSafe:
      "Asas sihat: kesemua 12 bulan kekal hijau di atas penampan sasaran.",
    removeItemAria: (label) => `Buang ${label}`,
  },
  dashboard: {
    safeMonths: "Bulan Selamat",
    emptyRatio: "— / 12",
    waitingSetup: "Menunggu persediaan bulanan",
    totalCommitments: "Jumlah Komitmen",
    noActiveOutlook: "Tiada unjuran aktif dikira",
    nextShortfall: "Kekurangan Seterusnya",
    notSetYet: "Belum ditetapkan",
    configureSetupFirst: "Konfigurasikan persediaan bulanan anda dahulu",
    jomTitle: "Jom semak aliran tunai 12 bulan anda",
    jomSubtitle:
      "Masukkan pendapatan bulanan dan kos tetap di Tetapan — atau muatkan Fixture F Sampel untuk meneroka terus secara luar talian.",
    openBudgetSetup: "Buka Persediaan Bajet",
    addPlansBtn: "Tambah Rancangan",
    previewBanner:
      "Mempratonton jadual simulasi what-if / pembetulan di atas garis dasar anda.",
    backToBaseline: "Kembali ke Asal",
    statusSafeMonths: "Status · Bulan Selamat",
    tightShortfallCounts: (amber, red) => `${amber} ketat · ${red} kekurangan`,
    simulationConfidence: "Keyakinan Simulasi",
    running: "Sedang mengira...",
    lowestPct: (pct) => `${pct}% terendah`,
    pending: "Menunggu",
    avgPGreenNote: (pct) =>
      `${pct}% purata P(hijau) dengan turun naik perbelanjaan 10%`,
    monteCarloNote: "Kebarangkalian Monte Carlo (N=5,000)",
    windowOutflow: (formatted) => `Perbelanjaan 12 bulan: ${formatted}`,
    allAboveZero: "Semua 12 bulan kekal melebihi sifar",
  },
  plansView: {
    tabAria: "Bahagian Rancangan",
    scanOrPaste: "Imbas atau Tampal",
    activePlansCount: (n) => `Rancangan Aktif (${n})`,
    switchedToManual: "Bertukar ke borang pelan manual.",
  },
  planImport: {
    title: "Import Rancangan daripada Tangkapan Skrin atau Teks",
    fallbackPrivacyLine:
      "Kami menyimpan butiran log masuk anda. Rancangan dan tangkapan skrin kekal pada peranti anda; tangkapan skrin dan audio hanya dihantar ke ILMU (bukan OpenRouter), dan apabila sandaran aktif teks boleh dihantar ke ILMU atau OpenRouter dan tidak disimpan oleh kami.",
    screenshotLabel: "Tangkapan Skrin Rancangan (pilihan)",
    pasteLabel: "Atau Tampal Butiran Rancangan (EN / BM)",
    pastePlaceholder: "cth. Atome Phone RM500 x 6 due 15 Dis 2026",
    readingDetails: "Membaca butiran rancangan dengan teliti...",
    typeValuePlaceholder: "Atau taip nilai yang betul",
    submitAnswer: "Hantar Jawapan",
    readingBtn: "Membaca...",
    readWithAiBtn: "Baca dengan AI",
    loadSampleA: "Muat Sampel Pelan A",
    loadSampleB: "Muat Sampel Pelan B",
    errLiveUnavailable:
      "Log masuk AI langsung tiada sekarang. Tukar ke Mod Sampel atau guna borang manual.",
    errApplySetup:
      "Simpan Persediaan Bulanan dahulu supaya semakan kesan 12 bulan boleh dijalankan.",
    errUploadOrPaste: "Muat naik gambar atau tampal teks pelan dahulu.",
    errNotAuth:
      "Sila log masuk dahulu untuk membaca pelan dengan AI, atau guna borang manual.",
    errQuota:
      "Kuota panggilan AI harian penuh. Anda boleh terus tambah rancangan secara manual di bawah.",
    errNotConfigured:
      "Penyedia AI langsung belum dikonfigurasikan pada pelayan. Guna borang manual di bawah.",
    errCapNotVerified:
      "Keupayaan model AI langsung belum disahkan. Guna Mod Sampel atau borang manual.",
    errParseUnsafe:
      "Kami tidak dapat mengesahkan semua medan dengan selamat. Sila masukkan pelan secara manual di bawah.",
    errGeneric:
      "Tidak dapat mengekstrak pelan secara automatik. Sila guna borang manual di bawah.",
    partialPrefillNotice:
      "Butiran tersedia diekstrak — sila lengkapkan medan bertanda di bawah",
  },
  planForm: {
    title: "2. Pelan Ansuran & BNPL",
    subtitle: "Tambah setiap pelan ansuran atau BNPL yang masih aktif.",
    nameLabel: "Nama Pelan",
    namePlaceholder: "cth. Pelan telefon",
    monthlyLabel: "Bayaran Bulanan (RM)",
    monthlyPlaceholder: "cth. 600 atau RM600",
    remainingLabel: "Baki Ansuran",
    remainingPlaceholder: "cth. 4",
    firstDueLabel: "Bulan Mula Bayar",
    firstDuePlaceholder: "cth. 2026-12",
    missingRequired: "Tiada — wajib",
    addPlanBtn: "Tambah Pelan",
    emptyNote:
      "Tiada pelan ansuran ditambah lagi. Tambah di atas atau import tangkapan skrin untuk dimasukkan dalam jadual 12 bulan.",
    checkPlanFeesBtn: "Semak caj pelan ini",
    planSummaryFrom: (amount, count, month) =>
      `${amount} × ${count} mulai ${month}`,
    detectedTotal: (amount) => `Jumlah keseluruhan dikesan: ${amount}`,
    detectedProvider: (provider) => `Penyedia dikesan: ${provider}`,
    interpretedDueMonth: (month, notes) =>
      `Bulan mula ditafsir sebagai ${month} (${notes}).`,
  },
  confirmCard: {
    title: "Sahkan Pelan Diekstrak",
    arithmeticMismatch: (errors) =>
      `Ketidakpadanan kiraan dikesan: ${errors}.`,
    originalInput: "Input Asal",
    screenshotAlt: "Tangkapan skrin pelan dimuat naik",
    sourceSnippets: "Petikan sumber dibaca:",
    extractedValues: "Nilai Diekstrak",
    confidenceLabel: (value) => `Keyakinan: ${value}`,
    uncalibrated: "tidak ditentukur",
    flaggedBadge: "Ditandai",
    assumptionLabel: (notes) => `Andaian: ${notes}`,
    acceptFlagged: "Terima nilai bertanda seperti dipaparkan",
    acknowledgeCheck: (label) => `Sahkan semakan ${label} bertanda`,
    notDetected: "Tidak dikesan",
    unresolvedWarning: (n) =>
      `${n} medan bertanda mesti diedit atau disahkan sebelum disimpan.`,
    readyToAdd: "Sedia ditambah ke pelan disahkan anda.",
    enterManuallyInstead: "Masukkan Manual Sahaja",
    confirmAndAdd: "Sahkan & Tambah Pelan",
    totalAmountLabel: "Jumlah Keseluruhan",
    totalInstalmentsLabel: "Jumlah Ansuran",
    outstandingLabel: "Baki Tertunggak",
    placeName: "cth. BNPL Telefon",
    placeMonthly: "cth. 500.00",
    placeRemaining: "cth. 6",
    placeFirstDue: "cth. 2026-12",
  },
  behind: {
    title: "Saya Tertunggak — Perancang Kejar Bayaran",
    subtitleWithStart: (start) =>
      `Terokai agihan kejar bayaran merentasi ${start}..+2 tanpa menolak mana-mana bulan ke paras merah.`,
    subtitleDefault:
      "Terokai agihan kejar bayaran merentasi 3 bulan akan datang tanpa menolak mana-mana bulan ke paras merah.",
    safetyTailNote:
      "SafeMonth tidak pernah menganggar caj lewat atau meminta nombor akaun mahupun IC.",
    overdueLabel: "Jumlah tertunggak (RM)",
    overduePlaceholder: "cth. RM 1,000.00",
    lateCountLabel: "Bilangan ansuran lewat (pilihan)",
    lateCountPlaceholder: "Bilangan pilihan (cth. 2)",
    issuerLabel: "Nama pengeluar / bank (pilihan)",
    issuerPlaceholder: "cth. Pasukan Kad Kredit",
    findOptionsBtn: "Cari Pilihan Kejar Bayaran",
    sample1000Btn: "Sampel RM1,000 Tertunggak",
    sample5000Btn: "Sampel RM5,000 (Tiada Pelan Sesuai)",
    emptyTitle: "Tiada pelan kejar bayaran muat tanpa bulan merah",
    emptyDesc: (months) =>
      `Merentasi ${months} (tunai, 3, 6, atau 12 bulan), setiap jadual meninggalkan sekurang-kurangnya satu bulan di bawah RM 0.00.`,
    proposalsTitle: (n) => `Cadangan Kejar Bayaran (${n})`,
    overduePrefix: (amount) => `Tertunggak: ${amount}`,
    cashBadge: "Tunai",
    monthsBadge: (n) => `${n} bulan`,
    startPrefix: (month) => `Mula ${month}`,
    lumpSumSuffix: (amount) => `${amount} sekali bayar`,
    instalmentLine: (amount, term) => `${amount}/bln × ${term}`,
    tightAmberLabel: "Ketat (ambar):",
    allGreenLabel: "Semua bulan terlibat kekal hijau",
    previewBtn: "Pratonton",
    draftLetterBtn: "Draf Surat",
    letterCardTitle: "Surat Permohonan Kejar Bayaran",
    placeholdersNote:
      "Guna pemegang tempat ([Your name], [Account number]). Semak dan edit sebelum salin. SafeMonth tidak menghantar mesej bagi pihak anda.",
    feeSummaryToggle:
      "Pilihan: Sahkan klausa caj lewat daripada T&S (tiada anggaran)",
    termsAria: "Teks terma pilihan untuk pengesahan caj",
    termsPlaceholder:
      "Tampal teks T&S pengeluar jika ingin memetik klausa caj sah...",
    scanTermsBtn: "Sahkan Klausa Caj",
    scanningBtn: "Mengimbas...",
    letterAria: "Draf surat permohonan kejar bayaran",
    letterPlaceholder:
      "Pilih satu cadangan dan klik Draf Surat untuk menjana templat berasas dengan pemegang tempat...",
    copyDraftBtn: "Salin Draf Diedit",
    errSetupFirst:
      "Simpan Persediaan Bulanan dalam Tetapan dahulu supaya aliran tunai anda boleh disemak.",
    errInvalidOverdue:
      "Masukkan jumlah tertunggak positif yang sah dalam RM (cth. RM1,000 atau 1000.00).",
    errInvalidLateCount:
      "Bilangan ansuran lewat mesti nombor bulat positif atau dibiarkan kosong.",
    errPasteTerms: "Tampal teks T&S dahulu untuk menyemak klausa caj lewat.",
    errTermsAuth:
      "Tukar ke Mod Sampel atau log masuk untuk mengimbas T&S.",
    verifiedClauses: (n) => `${n} klausa T&S disahkan.`,
    noVerifiedClauses:
      "Tiada klausa caj sah sepadan; tiada caj lewat akan diandaikan.",
    scanTermsFailed:
      "Tidak dapat mengimbas T&S sekarang; tiada caj lewat diandaikan.",
    authToDraft: "Tukar ke Mod Sampel atau log masuk untuk mendraf.",
    draftedTemplateNote: "Dijana daripada templat kejar bayaran enjin disahkan.",
    draftedGroundedNote:
      "Berpandukan angka jadual disahkan. Semak sebelum menyalin.",
    draftFailed: "Tidak dapat mendraf surat sekarang.",
  },
  fees: {
    title: "Penanda Caj Terma",
    titleWithPlan: (planName) => `Penanda Caj Terma — ${planName}`,
    proofNote:
      "Semakan membuktikan teks wujud, bukan model memahaminya.",
    pastePrompt: "Tampal teks Terma & Syarat pelan anda di bawah",
    trySampleBtn: "Cuba T&S sampel",
    termsAria: "Teks terma dan syarat",
    placeholder:
      "cth. Caj bayaran lewat RM10 dikenakan jika bayaran diterima selepas tarikh matang.",
    checkingBtn: "Menyemak klausa...",
    analyzeBtn: "Tanda Caj dalam Terma",
    conditionLabel: "Syarat:",
    rejectedNote: (n) =>
      `Menolak ${n} tuntutan caj tidak disahkan kerana petikan atau angka tidak sepadan teks asal.`,
    errAuth: "Tukar ke Mod Sampel atau log masuk untuk Mod Langsung.",
    errEmpty: "Tampal teks terma dahulu.",
    errAnalyze: "Tidak dapat menganalisis terma sekarang.",
  },
  drafter: {
    title: "Pendraf Surat Kesukaran / Penjadualan Semula",
    subtitle:
      "Semak dan edit draf di bawah sebelum menyalin. SafeMonth tidak menghantar mesej untuk anda.",
    issuerPlaceholder: "Nama pengeluar / bank (pilihan)",
    draftingBtn: "Mendraf...",
    draftBtn: "Draf Surat Penjadualan",
    letterAria: "Draf surat penjadualan semula",
    placeholder: "Draf surat anda akan muncul di sini untuk diedit...",
    copyBtn: "Salin Draf Diedit",
    errSetup: "Simpan Persediaan Bulanan dahulu supaya angka jadual wujud.",
    errAuth: "Tukar ke Mod Sampel atau log masuk untuk Mod Langsung.",
    noteFallback:
      "Dijana daripada templat enjin deterministik (output tidak disahkan ditolak).",
    noteGrounded:
      "Berpandukan angka jadual disahkan. Edit sebelum menyalin.",
    errDraft: "Tidak dapat menjana draf sekarang.",
  },
  advisor: {
    previewUpdated: "Pratonton dikemas kini pada Ringkasan 12 bulan anda.",
    viewOutlookBtn: "Lihat Ringkasan 12 Bulan",
  },
  whatIf: {
    title: "Tanya What-If",
    subtitle:
      "Tanya tentang pembelian dalam Bahasa Inggeris atau Bahasa Melayu. Setiap angka dan bulan disahkan oleh enjin deterministik.",
    inputAria: "Soalan what-if",
    placeholder: "Bolehkah saya beli laptop RM3,000 pada bulan Mac?",
    checkingBtn: "Menyemak...",
    checkBtn: "Semak Kemampuan",
    sampleLaptopBtn: "Jalankan Sampel Laptop What-If",
    runningSim: "Menjalankan simulasi what-if...",
    shortfallSelected: (month) =>
      `Bulan kekurangan dipilih: ${month}. Semak masa pembelian atau pecahan ansuran lebih selamat?`,
    redMonthPrompt:
      "Jadual 12 bulan anda mempunyai sekurang-kurangnya satu bulan merah. Semak masa atau pecahan ansuran yang lebih selamat?",
    findingFixes: "Mencari pembetulan disahkan...",
    errFixAuth: "Tukar ke Mod Sampel atau log masuk untuk jalankan Betulkan.",
    errFixSetup: "Simpan Persediaan Bulanan anda dahulu.",
    errFixFailed:
      "Tidak dapat menjalankan Betulkan sekarang. Jadual anda kekal.",
    errAuth:
      "Log masuk AI langsung tidak tersedia. Tukar ke Mod Sampel atau log masuk dengan Clerk.",
    errSetup: "Simpan Persediaan Bulanan dahulu sebelum bertanya what-if.",
    errEmpty: "Masukkan soalan what-if dahulu.",
    errQuota:
      "Kuota panggilan AI harian penuh. Jadual tempatan anda kekal tersedia.",
    errNotConfigured: "Penyedia AI langsung belum dikonfigurasikan pada pelayan.",
    errCapNotVerified:
      "Keupayaan model AI belum disahkan. Guna Mod Sampel atau jalankan pnpm probe:ilmu.",
    errGeneric:
      "Tidak dapat melengkapkan semakan what-if sekarang. Jadual asal kekal.",
  },
  solver: {
    title: "Carian Pilihan Bersyarat",
    subtitle:
      "Sahkan cip kekangan sebelum mencari pilihan tunai dan ansuran 3/6/12 bulan merentasi 12 bulan.",
    purchaseNameLabel: "Nama Pembelian",
    purchaseAmountLabel: "Jumlah Pembelian (RM)",
    int3Label: "Jumlah Faedah 3-bln (RM, pilihan)",
    int6Label: "Jumlah Faedah 6-bln (RM, pilihan)",
    int12Label: "Jumlah Faedah 12-bln (RM, pilihan)",
    constraintsAria: "Kekangan bahasa tabii",
    constraintsPlaceholder:
      "cth. tiada ansuran baharu, simpan baki RM200, hadkan Mac bawah RM3,400",
    parsingBtn: "Mentafsir...",
    parseBtn: "Tafsir Kekangan",
    solveBtn: "Sahkan & Selesai",
    removeConstraintAria: "Buang kekangan",
    notUnderstoodLabel: "Tidak difahami (tidak digunakan):",
    assumesZeroInt: "Mengandaikan faedah 0% (tiada faedah ansuran diberi).",
    baselineRedWarning: (months) =>
      `Jadual sedia ada sudah mempunyai bulan merah di luar pembelian ini: ${months}.`,
    noFeasible:
      "Tiada pilihan memenuhi semua kekangan disahkan tanpa bulan merah.",
    cashOnly: "Tunai sahaja (tiada ansuran baharu)",
    protectSavings: (amount) =>
      `Simpan sekurang-kurangnya ${amount} baki pada bulan terlibat`,
    maxOutflow: (month, amount) => `Had keluar maksimum pada ${month}: ${amount}`,
    maxTerm: (n) => `Tempoh ansuran maksimum: ${n} bulan`,
    cashInMonth: (month) => `Tunai pada ${month}`,
    monthsFrom: (n, month) => `${n} bulan dari ${month}`,
    cashBadge: "Tunai",
    monthsShortBadge: (n) => `${n} bln`,
    feasible: "Sesuai",
    totalCost: (amount) => `Jumlah kos: ${amount}`,
    previewBtn: "Pratonton",
    errSetupParse: "Simpan Persediaan Bulanan sebelum mentafsir kekangan.",
    errAuthParse:
      "Tukar ke Mod Sampel atau log masuk untuk mentafsir kekangan bahasa tabii.",
    errParseFailed: "Tidak dapat mentafsir kekangan sekarang.",
    errSetupSolve: "Simpan Persediaan Bulanan anda dahulu.",
    errNameRequired: "Nama pembelian diperlukan.",
    errAmountRequired: "Masukkan jumlah pembelian positif yang sah dalam RM.",
    errInvalidInterest: (term) => `Jumlah faedah ${term}-bulan tidak sah.`,
  },
  setupForm: {
    title: "1. Persediaan Bulanan · Garis Asas Bulanan Lalai",
    subtitle:
      "Masukkan pendapatan bersih bulanan, kos tetap, dan sasaran penampan keselamatan.",
    incomeLabel: "Pendapatan Bulanan (RM)",
    incomePlaceholder: "cth. 4000 atau RM4,000.00",
    fixedLabel: "Perbelanjaan Tetap (RM)",
    fixedPlaceholder: "cth. 2500",
    bufferLabel: "Penampan Keselamatan (RM)",
    bufferPlaceholder: "cth. 300",
    startMonthLabel: "Bulan Mula",
    startMonthPlaceholder: "cth. 2026-12",
    applyBtn: "Gunakan Persediaan",
    interpretedStartMonth: (month, notes) =>
      `Bulan mula ditafsir sebagai ${month} (${notes}).`,
    overridesToggle: "Pelarasan Mengikut Bulan (Pilihan)",
    overridesHint:
      "Biarkan kosong untuk guna Garis Asas Bulanan Lalai. Sesuai untuk bulan bonus, perbelanjaan perayaan, atau cukai jalan dan insurans tahunan.",
    overridesModifiedCount: (n) => `${n} bulan dilaraskan`,
    overridesMonthCol: "Bulan",
    overridesIncomeCol: "Pendapatan (RM)",
    overridesFixedCol: "Perbelanjaan Tetap (RM)",
    overridesBufferCol: "Penampan Keselamatan (RM)",
    overridesResetRow: "Set semula",
    overridesResetMonth: "Set semula bulan ini",
    overridesResetAll: "Set semula semua pelarasan",
    overridesSelectLabel: "Pilih bulan untuk dilaraskan",
    overridesRemoveChipAria: (month) => `Padam pelarasan untuk ${month}`,
    overridesModifiedBadge: "Tersuai",
    overridesErrInvalid: "Masukkan jumlah RM bukan negatif atau biarkan kosong.",
    overridesSaveBtn: "Simpan Pelarasan",
  },
  storage: {
    unlockTitle: "Buka Kunci Data Tempatan",
    unlockSubtitle:
      "Persediaan dan rancangan anda disulitkan pada peranti ini. Masukkan frasa laluan untuk memulihkan atau kosongkan data tempatan.",
    passphraseAria: "Frasa laluan",
    passphrasePlaceholder: "Masukkan frasa laluan",
    unlockBtn: "Buka Kunci",
    clearBtn: "Padam Data Saya",
    deviceStorageLabel: "Storan Peranti:",
    savedAuto: "Disimpan secara automatik dalam IndexedDB pada pelayar ini.",
    encryptedOn: "Penyulitan frasa laluan diaktifkan.",
    encryptedOff: "Penyulitan frasa laluan adalah pilihan.",
    disableEncBtn: "Matikan Penyulitan",
    enableEncBtn: "Aktifkan Penyulitan Pilihan",
    optPassAria: "Frasa laluan penyulitan pilihan",
    optPassPlaceholder: "Frasa laluan pilihan untuk menyulitkan data tempatan",
  },
  schedule: {
    title: "3. Paparan Aliran Tunai 12 Bulan",
    subtitleBase: "Semua angka dikira secara deterministik dalam sen integer.",
    subtitleMonteCarlo:
      "P(hijau) disimulasikan dalam Web Worker (turun naik belanja 10%, N=5,000).",
    totalCommitments: "Jumlah Komitmen Pelan",
    windowOutflow: "Perbelanjaan 12 Bulan",
    gridAria: "Jubin aliran tunai 12 bulan",
  },
  monthTile: {
    shortfallMonth: "Bulan kekurangan",
    fixIt: "Betulkan",
    roomLabel: "Ruang",
    roomTextPositive: (amount) => `Muat sehingga ${amount} tunai tambahan`,
    roomTextShortfall: (amount) =>
      `Tiada ruang tambahan · ${amount} di bawah penampan`,
    roomTextZero: "Tepat pada penampan · RM 0.00 ruang tambahan",
  },
  statusBadge: {
    green: "Aman · hijau",
    amber: "Ketat · ambar",
    red: "Kekurangan · merah",
  },
  fixTrace: {
    title: "Jejak Penaakulan",
    verifiedTemplate: "Templat enjin disahkan • Disemak oleh enjin",
    verifiedCore: "Disahkan dengan enjin teras • Disemak oleh enjin",
    verifiedFixes: "Pembetulan Disahkan",
    noVerifiedFix:
      "Tiada pembetulan disahkan dapat membuang semua bulan merah tanpa mencipta bulan merah baharu.",
    checkedByEngineChip: "disemak oleh enjin",
    totalCommitments: (amount) => `Jumlah komitmen: ${amount}`,
    applyFix: "Guna Pembetulan",
    rejectedCandidates: "Calon Ditolak",
  },
  voice: {
    recordFailed: "Rakaman audio gagal. Sila taip pertanyaan anda.",
    micUnavailable: "Mikrofon tiada. Sila taip pertanyaan anda.",
    transcribeFailed: "Transkripsi audio gagal. Sila taip pertanyaan anda.",
    pttTitle: "Input suara tekan-untuk-sebut (Bahasa Inggeris / Bahasa Melayu)",
    stopVoiceAria: "Hentikan input suara",
    startVoiceAria: "Mulakan input suara",
    stopListening: "Henti Mendengar",
    voiceInput: "Input Suara",
    transcribing: "Menyalin audio...",
    stopTranscribeIlmu: "Henti & Salin (ILMU)",
    recordIlmuAsr: "Rakam ILMU ASR",
  },
  errorBoundary: {
    title: "SafeMonth mengalami ralat paparan",
    body: "Jangan risau — rancangan anda dalam IndexedDB tidak terjejas. Muat semula atau set semula paparan untuk meneruskan.",
    resetBtn: "Set Semula Paparan",
  },
  provenance: {
    heardByAsr: "Didengar oleh ASR",
    readByGlm: "Dibaca oleh GLM",
    readByVision: "Dibaca oleh Penglihatan",
    reasonedByGlm: "Difikirkan oleh GLM",
    understoodByIlmu: "Difahami oleh ILMU",
    plannedBySearch: (n) => `Dirancang oleh carian (${n} pilihan disemak)`,
    checkedByEngine: "Disemak oleh enjin",
    sampleModeMock: "Mod sampel (mock)",
    chainAria: "Rantaian pengesahan",
    fallbackBadge: (provider, model) => `Dilayan sandaran (${provider} / ${model})`,
    ilmuBadge: (model, escalated) =>
      `Dilayan ILMU (${model}${escalated ? " • dieskalasi" : ""})`,
    otherProviderBadge: (provider, model) => `Dilayan ${provider} (${model})`,
  },
  wishlist: {
    title: "Perancang Senarai Hajat",
    subtitle:
      "Rancang sehingga 5 pembelian mengikut aliran tunai 12 bulan anda. Tiada apa-apa disimpan ke rancangan aktif.",
    inputLabel: "Sebut atau senaraikan barang yang ingin dibeli",
    inputPlaceholder:
      "cth. laptop RM3,000, phone RM2,000, trip RM1,500 pada Jun, laptop wajib",
    parseBtn: "Baca Senarai Hajat",
    parsingBtn: "Membaca senarai hajat...",
    trySampleBtn: "Muat Contoh Senarai Hajat",
    addItemBtn: "+ Tambah item",
    itemsHeading: (n) => `Item (${n}/5)`,
    emptyItems:
      "Tambah item secara manual di bawah atau tampal senarai hajat di atas untuk melihat apa yang muat.",
    itemNameLabel: "Nama item",
    itemNamePlaceholder: "cth. Laptop",
    amountLabel: "Jumlah (RM)",
    amountPlaceholder: "cth. 3000",
    priorityLabel: "Keutamaan (1 = tertinggi)",
    requiredLabel: "Mesti beli (wajib)",
    earliestLabel: "Bulan terawal",
    latestLabel: "Bulan terakhir",
    anyMonthOption: "Mana-mana bulan",
    methodsLabel: "Kaedah bayaran",
    methodBoth: "Tunai atau ansuran",
    methodCashOnly: "Tunai sahaja",
    methodInstalmentOnly: "Ansuran sahaja",
    termsLabel: "Tempoh ansuran",
    interestLabel: "Faedah mengikut tempoh (pilihan, RM)",
    interestPlaceholder: "cth. 6:120",
    globalControlsHeading: "Peraturan & kekangan global",
    safetyLabel: "Tahap keselamatan",
    safetyNoRed: "Pastikan setiap bulan terlibat sekurang-kurangnya ketat",
    safetyStayGreen: "Pastikan setiap bulan terlibat kekal hijau",
    constraintsLabel: "Kekangan pilihan",
    optimiseBtn: "Rancang Senarai Hajat",
    optimisingBtn: "Merancang dalam worker latar...",
    workerProgress: "Menyemak slot dan gabungan ansuran yang sah...",
    truncatedBanner: "Terbaik ditemui dalam had carian.",
    timelineHeading: "Garis masa dirancang",
    noScheduled: "Tiada item dapat dijadualkan di bawah peraturan semasa.",
    placedCashLine: (name, monthName, amount) =>
      `${name}: Tunai pada ${monthName} (${amount})`,
    placedInstalmentLine: (name, term, monthName, partsText) =>
      `${name}: ${term} bulan dari ${monthName} (${partsText})`,
    skippedHeading: "Item dilangkau",
    reasonNoSlot: "Tiada bulan atau tempoh ansuran yang muat dengan selamat.",
    reasonConstraints: "Dikecualikan oleh kekangan aktif anda.",
    closestMissLine: (amount, monthYear) =>
      `Kurang ${amount} pada ${monthYear}`,
    copySummaryBtn: "Salin ringkasan",
    notUnderstoodLabel: "Tidak difahami / tidak dibaca:",
    verdictInfeasible: "Tidak dapat memuatkan semua item wajib dengan selamat.",
    verdictOkAll: (n) =>
      `Semua ${n} item muat dengan selamat dalam jadual 12 bulan anda.`,
    verdictOkPartial: (placed, skipped) =>
      `${placed} item dijadualkan; ${skipped} dilangkau.`,
    errSetupRequired:
      "Tetapkan pendapatan dan kos tetap bulanan dalam Tetapan (atau muat Fixture F Sampel) dahulu.",
    errParseUnavailable:
      "AI langsung tidak tersedia. Sunting item di bawah atau tukar ke Mod Sampel.",
    errParseFailed:
      "Tidak dapat membaca senarai hajat sekarang. Anda boleh sunting item di bawah.",
    errOptimiserFailed:
      "Tidak dapat mengira pelan yang disahkan bagi input tersebut. Semak jumlah dan julat bulan.",
    errAmountMissing: (label) =>
      `Masukkan jumlah positif dalam RM untuk "${label}".`,
    summaryTitle: "Ringkasan Senarai Hajat SafeMonth (Pratonton, tiada disimpan)",
    counterfactualHeading: "Ruang & cara kekalkan setiap bulan hijau",
    seeRoomByMonth: "Lihat Ruang & jadual 12 bulan",
    clipboardUnavailable:
      "Salinan papan klip tidak tersedia di sini.",
    addScheduledToPlansBtn: "Tambah Item Dijadualkan ke Pelan",
    addingScheduledToPlansBtn: "Menambah ke pelan…",
    addedToPlansBtn: "Ditambah ke Pelan",
    addedToPlansBadge: "Ditambah ke Pelan",
    addedToPlansBanner: (n) =>
      `Menambah ${n} item senarai hajat ke pelan aktif anda — Ringkasan dikemas kini.`,
    addPlansVerifyFailed:
      "Tidak dapat mengesahkan item dijadualkan dengan tetapan pelan anda. Tiada apa ditambah.",
    addPlansSignInRequired:
      "Log masuk untuk menyimpan item senarai hajat ke pelan peranti anda. Tiada apa ditambah.",
    addPlansSaveFailed:
      "Tidak dapat menyimpan pelan pada peranti ini. Tiada apa ditambah.",
  },
  firstRun: {
    basicsCardTitle: "Satu langkah pantas: beritahu asas bulanan anda",
    basicsCardSubtitle:
      "Kami perlukan pendapatan bersih bulanan dan kos tetap untuk mengira ruang tunai sebenar dalam sen integer. Biarkan penampan kosong untuk RM 0 (Tiada penampan).",
    incomeExamplePlaceholder: "cth. RM 4,000",
    fixedExamplePlaceholder: "cth. RM 2,500",
    bufferOptionalLabel: "Penampan Keselamatan (RM, pilihan)",
    bufferExamplePlaceholder: "cth. RM 300 (atau kosong untuk RM 0)",
    incomeHelp: "Gaji bersih bulanan",
    fixedHelp: "Sewa, bil, barang dapur, minyak",
    bufferHelp: "Biarkan kosong untuk Tiada penampan (RM 0)",
    noCushionLabel: "Tiada penampan",
    saveBasicsBtn: "Simpan asas & papar keputusan",
    errIncomeRequired: "Masukkan pendapatan bulanan melebihi RM 0.",
    errFixedRequired: "Masukkan kos tetap bulanan (RM 0 atau ke atas).",
    errBufferInvalid: "Masukkan jumlah penampan bukan negatif atau biarkan kosong.",
    errMonthInvalid: "Masukkan bulan mula format YYYY-MM (cth. 2026-12).",
    pendingBatchReady: (n) =>
      `Kami ada ${n} pelan sedia untuk disemak. Masukkan asas bulanan anda untuk lihat tahun anda.`,
    pendingDraftReady: (name) =>
      `Draf${name ? ` (${name})` : ""} anda sedia. Masukkan asas bulanan untuk lihat tahun anda.`,
    pendingWishlistReady: (n) =>
      `Kami ada ${n} item senarai hajat sedia. Masukkan asas bulanan anda untuk merancangnya.`,
    checklistTitle: "Mula di sini",
    checklistProgress: (done, total) => `${done} daripada ${total}`,
    stepBasicsLabel: "Asas anda",
    stepBasicsCta: "Masukkan asas anda",
    stepPlansLabel: "Tambah pelan anda",
    stepPlansCta: "Tambah pelan anda",
    stepOverviewLabel: "Lihat tahun anda",
    stepOverviewCta: "Lihat tahun anda",
    stepDoneBadge: "Selesai",
    reopenChecklistBtn: "Papar Senarai Semak Permulaan",
    welcomeTitle: "Selamat datang ke SafeMonth",
    welcomeLine1:
      "SafeMonth menyemak pelan BNPL dan ansuran mengikut aliran tunai 12 bulan sebenar anda — semuanya kekal pada peranti anda.",
    welcomeLine2:
      "Mulakan dengan memasukkan asas bulanan, menyebut atau menampal pelan, atau cuba Mod Sampel luar talian.",
    welcomeTrySampleBtn: "Cuba Mod Sampel",
    welcomeLoadSampleBtn: "Muat Data Sampel",
    welcomeDismissBtn: "Tutup",
    noActivePlansMsg:
      "Tiada pelan aktif lagi — tambah atau imbas pelan BNPL/ansuran pertama anda untuk jejak kesannya.",
    noActivePlansCta: "Tambah pelan",
    overviewEmptyTitle: "Ringkasan 12 Bulan",
    overviewEmptyDesc:
      "Lihat bulan mana yang lapang, ketat, atau defisit sebaik sahaja asas bulanan disimpan.",
    plansEmptyDesc:
      "Imbas tangkap layar, sebut, atau taip pelan BNPL dan ansuran aktif anda untuk disemak sebelum disimpan.",
    advisorEmptyDesc:
      "Tanya sama ada pembelian baharu muat dengan selamat, uji kekangan, atau cari cara sah atasi bulan merah.",
    wishlistEmptyDesc:
      "Rancang sehingga 5 pembelian mengikut ruang tunai 12 bulan tanpa mengubah pelan tersimpan.",
    behindEmptyDesc:
      "Jika bayaran tertunggak, kira pilihan mengejar yang selamat dan draf surat permohonan yang tenang.",
    settingsEmptyDesc:
      "Tetapkan garis asas bulanan, pelarasan mengikut bulan, bahasa paparan, dan penyulitan tempatan pilihan.",
  },
  help: {
    buttonAria: (title) => `Bantuan halaman: ${title}`,
    closeBtn: "Tutup bantuan",
    neededLabel: "Diperlukan dahulu:",
    homeTitle: "Tambah & semak",
    homeBody:
      "Sebut, taip, atau muat naik tangkap layar untuk pratonton pembelian baharu atau tambah pelan ansuran aktif.",
    homeNeeded:
      "Asas bulanan anda (pendapatan & kos tetap) untuk mengira keputusan 12 bulan.",
    overviewTitle: "Ringkasan",
    overviewBody:
      "Memaparkan status aliran tunai 12 bulan, ruang setiap bulan, dan amaran defisit.",
    overviewNeeded:
      "Asas bulanan (pendapatan & kos tetap); pelan aktif adalah pilihan.",
    plansTitle: "Pelan",
    plansBody:
      "Import tangkap layar atau masukkan komitmen BNPL/ansuran aktif secara manual.",
    plansNeeded:
      "Butiran pelan (ansuran bulanan, baki bulan, bulan mula); asas membolehkan semakan kesan.",
    advisorTitle: "Tanya AI",
    advisorBody:
      "Ajukan soalan what-if pembelian, cari penyelesaian sah untuk bulan merah, atau tapis dengan kekangan.",
    advisorNeeded: "Asas bulanan disimpan dahulu.",
    wishlistTitle: "Senarai Hajat",
    wishlistBody:
      "Jadualkan sehingga 5 pembelian secara selamat dalam 12 bulan sebelum dimasukkan ke Pelan.",
    wishlistNeeded: "Asas bulanan disimpan dahulu.",
    behindTitle: "Tertunggak",
    behindBody:
      "Kira jadual bayaran kejar yang realistik untuk tunggakan, semak yuran T&S, dan draf surat bank.",
    behindNeeded: "Asas bulanan serta jumlah tertunggak.",
    settingsTitle: "Tetapan",
    settingsBody:
      "Tetapkan garis asas bulanan lalai, pelarasan bulan tertentu, bahasa, dan penyulitan tempatan pilihan.",
    settingsNeeded:
      "Tiada prasyarat — mulakan di sini atau guna data Sampel.",
  },
  draft: {
    restoredBanner:
      "Kerja anda yang belum selesai daripada sesi lalu telah dipulihkan.",
    discard: "Buang",
    dismissedNotice:
      "Draf dibuang. Pelan dan tetapan tersimpan anda tidak berubah.",
    saveErrorNotice:
      "Tidak dapat menyimpan draf secara tempatan sekarang — teks anda kekal di skrin sehingga halaman dimuat semula.",
    restoreErrorNotice:
      "Tidak dapat memulihkan draf tersimpan — bermula baharu dengan pelan tersimpan anda.",
  },
};
