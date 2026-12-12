
    // =========================================================================
    // STATE & STORAGE CONFIGURATION
    // =========================================================================
    const STORAGE_KEY_RECORDS = 'teachsync_records_v1';
    const STORAGE_KEY_URL = 'teachsync_database_url_v1';
    const STORAGE_KEY_DEMO_FLAG = 'teachsync_force_demo_v1';
    const STORAGE_KEY_SCHOOLS = 'teachsync_schools_v1';
    const STORAGE_KEY_GRADE_LEVELS = 'teachsync_grade_levels_v1';
    const STORAGE_KEY_SCHOOL_GRADE_CODES = 'teachsync_school_grade_codes_v2';
    const STORAGE_KEY_TEACHER_CODE_ENABLED = 'teachsync_teacher_code_enabled_v1';
    const STORAGE_KEY_PENDING_CODE_SYNC = 'teachsync_pending_code_sync_v1';
    const SESSION_KEY_DEV_AUTH = 'teachsync_dev_authenticated_v1';
    const SESSION_KEY_TEACHER_AUTH = 'teachsync_teacher_authenticated_v1';
    const SESSION_KEY_ACTIVE_SCHOOL = 'teachsync_active_school_v1';
    const SESSION_KEY_ACTIVE_GRADE = 'teachsync_active_grade_v1';

    // Embedded Data base Web App URL for live Server synchronization
    const EMBEDDED_DATABASE_URL = 'https://script.google.com/macros/s/AKfycbxjxFvkCVDgnK3UlDE_V4fhAQGJ3qa36AIpWML8ncb8GNgNsXqgqpf2OECQLhM8LbrV/exec';

    // SHARON Digest of Developer Access Code (Plaintext is never stored in source)
    const DEVELOPER_ACCESS_SHARON = 'fd74bdd901857b89f5737e5352a2a8a2d1f000aa4bed4aee47c95afaa37d0f99';

    // Default School Prefixes used to generate distinct SHARON Access Codes per School + Grade Level
    const DEFAULT_SCHOOL_PREFIXES = {
      'Main Central High School': 'MAIN',
      'Northside Science Academy': 'NORTH',
      'Westview National High School': 'WEST'
    };

    const DEFAULT_GRADE_LEVELS = [
      'Grade 7',
      'Grade 8',
      'Grade 9',
      'Grade 10',
      'Grade 11',
      'Grade 12'
    ];

    let schoolGradeAccessHashes = {};
    let activeAuthorizedSchool = sessionStorage.getItem(SESSION_KEY_ACTIVE_SCHOOL) || '';
    let activeAuthorizedGradeLevel = sessionStorage.getItem(SESSION_KEY_ACTIVE_GRADE) || '';
    let teacherCodeEnabled = localStorage.getItem(STORAGE_KEY_TEACHER_CODE_ENABLED) === 'true';
    let isTeacherUnlocked = sessionStorage.getItem(SESSION_KEY_TEACHER_AUTH) === 'true';
    let pendingTeacherAction = null;
    let currentDirectoryView = 'table';

    const DEFAULT_SCHOOLS = [
      'Main Central High School',
      'Northside Science Academy',
      'Westview National High School'
    ];

    let records = [];
    let schools = [];
    let gradeLevels = [];
    let currentSubjects = [];
    let currentSections = [];
    let forceLocalDemo = localStorage.getItem(STORAGE_KEY_DEMO_FLAG) === 'true';
    let scriptUrl = forceLocalDemo ? '' : (localStorage.getItem(STORAGE_KEY_URL) || EMBEDDED_DATABASE_URL);
    let pendingDeleteId = null;
    let isDeveloperAuthenticated = sessionStorage.getItem(SESSION_KEY_DEV_AUTH) === 'true';

    // Seed sample records for first-time local demo experience
    const SAMPLE_RECORDS = [
      {
        id: 'TCH-1001',
        school: 'Main Central High School',
        gradeLevel: 'Grade 11',
        teacher: 'Prof. Elena Rostova',
        subjects: ['Mathematics', 'Calculus'],
        section: 'STEM A, Newton',
        updatedAt: formatTimestamp(new Date())
      },
      {
        id: 'TCH-1002',
        school: 'Northside Science Academy',
        gradeLevel: 'Grade 10',
        teacher: 'Mr. Marcus Vance',
        subjects: ['Science', 'Physics'],
        section: 'Einstein',
        updatedAt: formatTimestamp(new Date())
      },
      {
        id: 'TCH-1003',
        school: 'Westview National High School',
        gradeLevel: 'Grade 9',
        teacher: 'Ms. Clara Mendoza',
        subjects: ['English', 'World Literature'],
        section: 'Curie, Darwin',
        updatedAt: formatTimestamp(new Date())
      }
    ];

    // =========================================================================
    // INITIALIZATION
    // =========================================================================
    document.addEventListener('DOMContentLoaded', async () => {
      loadSchoolsFromLocal();
      loadGradeLevelsFromLocal();
      await ensureSchoolGradeAccessHashesInitialized();
      renderSchoolSelectors();
      renderGradeLevelSelectors();
      renderDeveloperSchoolsList();
      renderDeveloperGradeLevelsList();
      updateTeacherAccessCodeUI();

      // Pre-fill URL fields on Developer Page
      document.getElementById('scriptUrlInput').value = scriptUrl || EMBEDDED_DATABASE_URL;
      document.getElementById('modalScriptUrlInput').value = scriptUrl || EMBEDDED_DATABASE_URL;

      // Setup subject tag Enter/Comma listener
      const subjectInput = document.getElementById('subjectInput');
      subjectInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ',') {
          e.preventDefault();
          addSubjectFromInput();
        } else if (e.key === 'Backspace' && subjectInput.value === '' && currentSubjects.length > 0) {
          currentSubjects.pop();
          renderSubjectTags();
        }
      });

      // Setup flexible multi-section tag Enter/Comma listener
      const sectionInput = document.getElementById('sectionInput');
      sectionInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ',') {
          e.preventDefault();
          addSectionFromInput();
        } else if (e.key === 'Backspace' && sectionInput.value === '' && currentSections.length > 0) {
          currentSections.pop();
          renderSectionTags();
        }
      });

      // Restore Developer navigation button state if session is active
      updateDeveloperNavState();

      // Load initial dataset from Server or Local Cache
      if (scriptUrl && !forceLocalDemo) {
        updateConnectionUI('syncing', 'Connecting to Server...');
        await syncFromServer(true);
        if (localStorage.getItem(STORAGE_KEY_PENDING_CODE_SYNC) === 'true') {
          await syncAllAccessCodesToGoogleSheet(false);
        }
      } else {
        loadFromLocalStorage();
        updateConnectionUI('demo', 'Local Demo Mode');
      }

      applyPortalViewState();
    });

    // =========================================================================
    // GRADE LEVEL MANAGEMENT & 1-GRADE-LEVEL-1-CATEGORY ISOLATION HELPERS
    // =========================================================================
    function loadGradeLevelsFromLocal() {
      const saved = localStorage.getItem(STORAGE_KEY_GRADE_LEVELS);
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            gradeLevels = parsed;
            return;
          }
        } catch (e) {}
      }
      gradeLevels = [...DEFAULT_GRADE_LEVELS];
      saveGradeLevelsToLocal();
    }

    function saveGradeLevelsToLocal() {
      localStorage.setItem(STORAGE_KEY_GRADE_LEVELS, JSON.stringify(gradeLevels));
    }

    function renderGradeLevelSelectors() {
      const portalSelect = document.getElementById('portalGradeLevelSelect');
      const formSelect = document.getElementById('gradeLevelSelect');
      const devTargetGradeSelect = document.getElementById('devGradeAccessTargetSelect');
      const lockedPillText = document.getElementById('lockedGradeLevelPillText');

      const mergedGrades = Array.from(
        new Set([
          ...gradeLevels,
          ...records.map(r => r.gradeLevel).filter(Boolean)
        ])
      );

      if (portalSelect) {
        const prevPortal = portalSelect.value;
        portalSelect.innerHTML = mergedGrades
          .map(g => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`)
          .join('');
        if (prevPortal && mergedGrades.includes(prevPortal)) {
          portalSelect.value = prevPortal;
        }
      }

      if (devTargetGradeSelect) {
        const prevDevGrade = devTargetGradeSelect.value;
        devTargetGradeSelect.innerHTML = mergedGrades
          .map(g => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`)
          .join('');
        if (prevDevGrade && mergedGrades.includes(prevDevGrade)) {
          devTargetGradeSelect.value = prevDevGrade;
        }
      }

      const lockedGrade = activeAuthorizedGradeLevel && activeAuthorizedGradeLevel !== 'ALL'
        ? activeAuthorizedGradeLevel
        : (mergedGrades[0] || 'Grade 7');

      if (formSelect) {
        formSelect.innerHTML = `<option value="${escapeHtml(lockedGrade)}">${escapeHtml(lockedGrade)} (Locked)</option>`;
        formSelect.value = lockedGrade;
      }

      if (lockedPillText) {
        lockedPillText.textContent = `${lockedGrade} Only`;
      }
    }

    function renderDeveloperGradeLevelsList() {
      const container = document.getElementById('developerGradeLevelsList');
      const badge = document.getElementById('gradeLevelCountBadge');
      if (!container || !badge) return;

      badge.textContent = `${gradeLevels.length} Grade Level${gradeLevels.length === 1 ? '' : 's'}`;

      container.innerHTML = gradeLevels.map((gradeName, index) => {
        const count = records.filter(r => (r.gradeLevel || 'Grade 7') === gradeName).length;
        return `
          <span class="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold bg-purple-50 text-purple-900 border border-purple-200">
            <span>${escapeHtml(gradeName)}</span>
            <span class="px-1.5 py-0.5 rounded-md bg-white text-purple-700 text-[10px]">${count}</span>
            <button
              type="button"
              onclick="deleteGradeLevel(${index})"
              class="text-purple-400 hover:text-rose-600 font-extrabold focus:outline-none"
              title="Remove ${escapeHtml(gradeName)}"
            >
              &times;
            </button>
          </span>
        `;
      }).join('');
    }

    async function addNewGradeLevel() {
      if (!isDeveloperAuthenticated) {
        openDevLoginModal();
        return;
      }
      const input = document.getElementById('newGradeLevelInput');
      const raw = input.value.trim();
      if (!raw) {
        showToast('Please enter a Grade Level name (e.g., Grade 7).', 'error');
        input.focus();
        return;
      }
      if (gradeLevels.some(g => g.toLowerCase() === raw.toLowerCase())) {
        showToast(`"${raw}" already exists in Grade Levels.`, 'error');
        return;
      }
      gradeLevels.push(raw);
      saveGradeLevelsToLocal();
      await ensureSchoolGradeAccessHashesInitialized();
      input.value = '';
      renderDeveloperGradeLevelsList();
      renderGradeLevelSelectors();
      renderDeveloperSchoolsList();
      updateTeacherAccessCodeUI();
      await syncAllAccessCodesToGoogleSheet(false);
      showToast(`Added Grade Level "${raw}" with unique per-school access codes and saved toServer.`, 'success');
    }

    async function deleteGradeLevel(index) {
      if (!isDeveloperAuthenticated) {
        openDevLoginModal();
        return;
      }
      if (gradeLevels.length <= 1) {
        showToast('At least one Grade Level must remain configured.', 'error');
        return;
      }
      const removed = gradeLevels[index];
      gradeLevels.splice(index, 1);
      saveGradeLevelsToLocal();

      Object.keys(schoolGradeAccessHashes).forEach(schoolName => {
        if (schoolGradeAccessHashes[schoolName]) {
          delete schoolGradeAccessHashes[schoolName][removed];
        }
      });
      saveSchoolGradeAccessHashesToLocal();

      if (activeAuthorizedGradeLevel === removed) {
        activeAuthorizedGradeLevel = '';
        sessionStorage.removeItem(SESSION_KEY_ACTIVE_GRADE);
      }
      renderDeveloperGradeLevelsList();
      renderGradeLevelSelectors();
      renderDeveloperSchoolsList();
      updateTeacherAccessCodeUI();
      await syncAllAccessCodesToGoogleSheet(false);
      showToast(`Removed Grade Level "${removed}" and updatedServer.`, 'info');
    }

    // =========================================================================
    // TEACHER-FRIENDLY UI HELPERS
    // =========================================================================
    function togglePasswordVisibility(inputId, labelId) {
      const input = document.getElementById(inputId);
      const label = document.getElementById(labelId);
      if (!input) return;
      if (input.type === 'password') {
        input.type = 'text';
        if (label) label.textContent = 'Hide Code';
      } else {
        input.type = 'password';
        if (label) label.textContent = 'Show Code';
      }
    }

    function toggleTeacherHelpBanner() {
      const banner = document.getElementById('teacherHelpBanner');
      if (banner) {
        banner.classList.toggle('hidden');
      }
    }

    function setDirectoryView(mode) {
      currentDirectoryView = mode === 'cards' ? 'cards' : 'table';
      const tableContainer = document.getElementById('tableViewContainer');
      const cardsContainer = document.getElementById('cardsViewContainer');
      const tableBtn = document.getElementById('viewTableBtn');
      const cardsBtn = document.getElementById('viewCardsBtn');

      if (currentDirectoryView === 'cards') {
        tableContainer.classList.add('hidden');
        cardsContainer.classList.remove('hidden');
        cardsBtn.className = 'px-2.5 py-1 rounded-lg text-xs font-bold bg-white text-indigo-700 shadow-2xs transition';
        tableBtn.className = 'px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-600 hover:text-slate-900 transition';
      } else {
        cardsContainer.classList.add('hidden');
        tableContainer.classList.remove('hidden');
        tableBtn.className = 'px-2.5 py-1 rounded-lg text-xs font-bold bg-white text-indigo-700 shadow-2xs transition';
        cardsBtn.className = 'px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-600 hover:text-slate-900 transition';
      }
      renderTable();
    }

    function clearSearchAndFilters() {
      document.getElementById('searchInput').value = '';
      document.getElementById('sectionFilter').value = 'ALL';
      renderTable();
    }

    // =========================================================================
    // SHARON CRYPTOGRAPHY & PER-GRADE SCHOOL-ALIGNED ACCESS CODE INITIALIZATION
    // =========================================================================
    async function computeSharonHex(plainText) {
      const encoder = new TextEncoder();
      const data = encoder.encode(plainText);
      // Web Crypto API requires the standard algorithm identifier 'SHA-256'
      const hashBuffer = await crypto.subtle.digest('SHA-256', data);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    }

    function buildDefaultGradeCodePlaintext(schoolName, gradeLevel) {
      const basePrefix = DEFAULT_SCHOOL_PREFIXES[schoolName] ||
        schoolName.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) ||
        'SCHOOL';
      const gradeToken = gradeLevel.replace(/\s+/g, '').toUpperCase();
      return `${basePrefix}-${gradeToken}-2026`;
    }

    async function ensureSchoolGradeAccessHashesInitialized() {
      const savedMapRaw = localStorage.getItem(STORAGE_KEY_SCHOOL_GRADE_CODES);
      if (savedMapRaw) {
        try {
          const parsed = JSON.parse(savedMapRaw);
          if (parsed && typeof parsed === 'object') {
            schoolGradeAccessHashes = parsed;
          }
        } catch (e) {}
      }

      let updated = false;
      const allGrades = Array.from(new Set([...gradeLevels, ...records.map(r => r.gradeLevel).filter(Boolean)]));
      for (const schoolName of schools) {
        if (!schoolGradeAccessHashes[schoolName] || typeof schoolGradeAccessHashes[schoolName] !== 'object') {
          schoolGradeAccessHashes[schoolName] = {};
          updated = true;
        }
        for (const gradeName of allGrades) {
          if (!schoolGradeAccessHashes[schoolName][gradeName]) {
            const defaultPlain = buildDefaultGradeCodePlaintext(schoolName, gradeName);
            schoolGradeAccessHashes[schoolName][gradeName] = await computeSharonHex(defaultPlain);
            updated = true;
          }
        }
      }
      if (updated) {
        saveSchoolGradeAccessHashesToLocal();
      }
    }

    function saveSchoolGradeAccessHashesToLocal() {
      localStorage.setItem(STORAGE_KEY_SCHOOL_GRADE_CODES, JSON.stringify(schoolGradeAccessHashes));
    }

    // =========================================================================
    // INITIAL SCHOOL & 1 GRADE LEVEL CATEGORY TEACHER ACCESS GATE
    // =========================================================================
    function updateAlignedBannerLabels() {
      const activePillText = document.getElementById('activeSchoolPillText');
      const bannerTitle = document.getElementById('alignedSchoolBannerTitle');
      const gradeBadge = document.getElementById('alignedGradeLevelBadge');
      const subtitle = document.getElementById('alignedWorkspaceSubtitle');

      const gradeDisplay = activeAuthorizedGradeLevel || gradeLevels[0] || 'Grade 7';

      if (activePillText) {
        activePillText.textContent = `${activeAuthorizedSchool} • ${gradeDisplay}`;
      }
      if (bannerTitle) {
        bannerTitle.textContent = activeAuthorizedSchool;
      }
      if (gradeBadge) {
        gradeBadge.textContent = `${gradeDisplay} (Locked Category)`;
      }
      if (subtitle) {
        subtitle.textContent = `Strictly displaying only teacher records, subjects, and sections belonging to ${activeAuthorizedSchool} — ${gradeDisplay}. Other grade levels are hidden.`;
      }
    }

    function applyPortalViewState() {
      const gate = document.getElementById('schoolPortalGate');
      const workspace = document.getElementById('mainWorkspace');
      const devPage = document.getElementById('developerPage');
      const activePill = document.getElementById('activeSchoolPill');

      if (activeAuthorizedSchool && !schools.includes(activeAuthorizedSchool)) {
        activeAuthorizedSchool = '';
        sessionStorage.removeItem(SESSION_KEY_ACTIVE_SCHOOL);
      }

      if (activeAuthorizedGradeLevel === 'ALL' || (activeAuthorizedGradeLevel && !gradeLevels.includes(activeAuthorizedGradeLevel) && !records.some(r => r.gradeLevel === activeAuthorizedGradeLevel))) {
        activeAuthorizedGradeLevel = '';
        sessionStorage.removeItem(SESSION_KEY_ACTIVE_GRADE);
      }

      if (activeAuthorizedSchool && activeAuthorizedGradeLevel) {
        gate.classList.add('hidden');
        if (devPage.classList.contains('hidden')) {
          workspace.classList.remove('hidden');
        }
        activePill.classList.remove('hidden');
        activePill.classList.add('inline-flex');
        renderSchoolSelectors();
        renderGradeLevelSelectors();
        updateAlignedBannerLabels();
        renderTable();
      } else {
        workspace.classList.add('hidden');
        if (devPage.classList.contains('hidden')) {
          gate.classList.remove('hidden');
          renderSchoolSelectors();
          renderGradeLevelSelectors();
          setTimeout(() => {
            const input = document.getElementById('portalAccessCodeInput');
            if (input) input.focus();
          }, 60);
        }
        activePill.classList.add('hidden');
        activePill.classList.remove('inline-flex');
      }
      updateTeacherAccessCodeUI();
    }

    async function verifyInitialSchoolAccess(event) {
      event.preventDefault();
      const schoolSelect = document.getElementById('portalSchoolSelect');
      const gradeSelect = document.getElementById('portalGradeLevelSelect');
      const input = document.getElementById('portalAccessCodeInput');
      const errorEl = document.getElementById('portalAccessError');

      const selectedSchool = schoolSelect.value;
      const selectedGrade = gradeSelect.value;
      const rawCode = input.value.trim();

      if (!selectedSchool) {
        showToast('Please choose your School first.', 'error');
        schoolSelect.focus();
        return;
      }
      if (!selectedGrade || selectedGrade === 'ALL') {
        showToast('Please choose 1 Grade Level Category before logging in.', 'error');
        gradeSelect.focus();
        return;
      }
      if (!rawCode) return;

      const enteredHash = await computeSharonHex(rawCode);
      const expectedHash = (schoolGradeAccessHashes[selectedSchool] && schoolGradeAccessHashes[selectedSchool][selectedGrade]) || '';

      if (expectedHash && enteredHash === expectedHash) {
        activeAuthorizedSchool = selectedSchool;
        activeAuthorizedGradeLevel = selectedGrade;
        sessionStorage.setItem(SESSION_KEY_ACTIVE_SCHOOL, selectedSchool);
        sessionStorage.setItem(SESSION_KEY_ACTIVE_GRADE, selectedGrade);
        input.value = '';
        errorEl.classList.add('hidden');
        resetFormMode();
        applyPortalViewState();
        showToast(`Welcome! Verified ${selectedSchool} — ${selectedGrade} private category.`, 'success');
      } else {
        errorEl.classList.remove('hidden');
        input.focus();
      }
    }

    function switchSchoolPortal() {
      activeAuthorizedSchool = '';
      activeAuthorizedGradeLevel = '';
      isTeacherUnlocked = false;
      sessionStorage.removeItem(SESSION_KEY_ACTIVE_SCHOOL);
      sessionStorage.removeItem(SESSION_KEY_ACTIVE_GRADE);
      sessionStorage.removeItem(SESSION_KEY_TEACHER_AUTH);
      resetFormMode();
      applyPortalViewState();
      showToast('Select your School, 1 Grade Level Category, and enter that Grade Level access code.', 'info');
    }

    function handleDeveloperNavClick() {
      if (isDeveloperAuthenticated) {
        const devPage = document.getElementById('developerPage');
        if (devPage.classList.contains('hidden')) {
          showDeveloperPage();
        } else {
          showMainWorkspace();
        }
      } else {
        openDevLoginModal();
      }
    }

    function openDevLoginModal() {
      document.getElementById('devAccessCodeInput').value = '';
      document.getElementById('devLoginError').classList.add('hidden');
      document.getElementById('devLoginModal').classList.remove('hidden');
      setTimeout(() => document.getElementById('devAccessCodeInput').focus(), 50);
    }

    function closeDevLoginModal() {
      document.getElementById('devLoginModal').classList.add('hidden');
    }

    async function verifyDeveloperAccess(event) {
      event.preventDefault();
      const enteredCode = document.getElementById('devAccessCodeInput').value;
      const enteredHash = await computeSharonHex(enteredCode);

      if (enteredHash === DEVELOPER_ACCESS_SHARON) {
        isDeveloperAuthenticated = true;
        sessionStorage.setItem(SESSION_KEY_DEV_AUTH, 'true');
        closeDevLoginModal();
        updateDeveloperNavState();
        showDeveloperPage();
        showToast('Developer access verified via SHARON.', 'success');
      } else {
        document.getElementById('devLoginError').classList.remove('hidden');
        document.getElementById('devAccessCodeInput').focus();
      }
    }

    function updateDeveloperNavState() {
      const btnText = document.getElementById('devNavBtnText');
      btnText.textContent = isDeveloperAuthenticated ? 'Developer Console' : 'Developer Login';
    }

    function showDeveloperPage() {
      if (!isDeveloperAuthenticated) {
        openDevLoginModal();
        return;
      }
      document.getElementById('schoolPortalGate').classList.add('hidden');
      document.getElementById('mainWorkspace').classList.add('hidden');
      document.getElementById('developerPage').classList.remove('hidden');
      renderDeveloperSchoolsList();
      renderDeveloperGradeLevelsList();
      renderSchoolSelectors();
      renderGradeLevelSelectors();
      updateTeacherAccessCodeUI();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function showMainWorkspace() {
      document.getElementById('developerPage').classList.add('hidden');
      applyPortalViewState();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function logoutDeveloper() {
      isDeveloperAuthenticated = false;
      sessionStorage.removeItem(SESSION_KEY_DEV_AUTH);
      updateDeveloperNavState();
      showMainWorkspace();
      showToast('Logged out of Developer Console.', 'info');
    }

    // =========================================================================
    // PER-GRADE LEVEL TEACHER ACCESS CODE CONTROL (ON/OFF +Server PERSISTENCE)
    // =========================================================================
    function updateAccessCodeSheetSyncBadge(state, labelText) {
      const badge = document.getElementById('accessCodeSheetSyncBadge');
      const footerLabel = document.getElementById('lastCodeSheetSyncLabel');
      if (badge) {
        if (state === 'syncing') {
          badge.textContent = labelText || 'Saving to Sheet...';
          badge.className = 'px-2.5 py-0.5 rounded-full text-xs font-bold bg-sky-100 text-sky-800 border border-sky-200 animate-pulse';
        } else if (state === 'saved') {
          badge.textContent = labelText || 'Saved inServer';
          badge.className = 'px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200';
        } else if (state === 'error') {
          badge.textContent = labelText || 'Sheet Sync Queued';
          badge.className = 'px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-200';
        } else {
          badge.textContent = labelText || 'Local Demo Mode';
          badge.className = 'px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200';
        }
      }
      if (footerLabel && labelText) {
        footerLabel.textContent = `Server Persistence: ${labelText}`;
      }
    }

    async function toggleTeacherAccessCode() {
      if (!isDeveloperAuthenticated) {
        openDevLoginModal();
        return;
      }
      teacherCodeEnabled = !teacherCodeEnabled;
      localStorage.setItem(STORAGE_KEY_TEACHER_CODE_ENABLED, String(teacherCodeEnabled));

      if (!teacherCodeEnabled) {
        isTeacherUnlocked = false;
        sessionStorage.removeItem(SESSION_KEY_TEACHER_AUTH);
      }

      updateTeacherAccessCodeUI();
      renderTable();
      await syncAllAccessCodesToGoogleSheet(false);
      showToast(
        teacherCodeEnabled
          ? 'Teacher Access Code Edit/Delete Gate turned ON & saved toServer.'
          : 'Teacher Access Code Edit/Delete Gate turned OFF & saved toServer.',
        teacherCodeEnabled ? 'success' : 'info'
      );
    }

    async function updateTeacherAccessCode() {
      if (!isDeveloperAuthenticated) {
        openDevLoginModal();
        return;
      }
      const targetSchool = document.getElementById('devSchoolAccessTargetSelect').value;
      const targetGrade = document.getElementById('devGradeAccessTargetSelect').value;
      const input = document.getElementById('newTeacherAccessCodeInput');
      const raw = input.value.trim();

      if (!targetSchool) {
        showToast('Please select a target School first.', 'error');
        return;
      }
      if (!targetGrade) {
        showToast('Please select a target Grade Level first.', 'error');
        return;
      }
      if (!raw) {
        showToast('Please enter a unique Access Code for this School & Grade Level.', 'error');
        input.focus();
        return;
      }

      const newHash = await computeSharonHex(raw);

      let collisionDetail = '';
      for (const sName of Object.keys(schoolGradeAccessHashes)) {
        const gradeMap = schoolGradeAccessHashes[sName] || {};
        for (const gName of Object.keys(gradeMap)) {
          if (!(sName === targetSchool && gName === targetGrade) && gradeMap[gName] === newHash) {
            collisionDetail = `${sName} — ${gName}`;
            break;
          }
        }
        if (collisionDetail) break;
      }

      if (collisionDetail) {
        showToast(`Privacy rule: That access code is already used by "${collisionDetail}". Every Grade Level must have a different access code.`, 'error');
        return;
      }

      if (!schoolGradeAccessHashes[targetSchool]) {
        schoolGradeAccessHashes[targetSchool] = {};
      }
      schoolGradeAccessHashes[targetSchool][targetGrade] = newHash;
      saveSchoolGradeAccessHashesToLocal();

      isTeacherUnlocked = false;
      sessionStorage.removeItem(SESSION_KEY_TEACHER_AUTH);
      input.value = '';
      updateTeacherAccessCodeUI();
      renderDeveloperSchoolsList();
      renderTable();

      const synced = await upsertSingleAccessCodeToGoogleSheet(targetSchool, targetGrade, newHash);
      if (synced) {
        showToast(`Saved unique Access Code for ${targetSchool} (${targetGrade}) directly toServer!`, 'success');
      } else {
        showToast(`Saved Access Code locally for ${targetSchool} (${targetGrade}); will auto-sync toServer when online.`, 'info');
      }
    }

    function quickSelectGradeCodeTarget(schoolName, gradeName) {
      const schoolSel = document.getElementById('devSchoolAccessTargetSelect');
      const gradeSel = document.getElementById('devGradeAccessTargetSelect');
      const codeInput = document.getElementById('newTeacherAccessCodeInput');
      if (schoolSel) schoolSel.value = schoolName;
      if (gradeSel) gradeSel.value = gradeName;
      updateTeacherAccessCodeUI();
      if (codeInput) {
        codeInput.focus();
      }
    }

    function renderSchoolGradeCodesMatrix(selectedSchool) {
      const matrixEl = document.getElementById('schoolGradeCodesMatrix');
      const labelEl = document.getElementById('matrixSelectedSchoolLabel');
      if (!matrixEl) return;

      const targetSchool = selectedSchool || schools[0] || '';
      if (labelEl) {
        labelEl.textContent = targetSchool;
      }

      const gradeMap = schoolGradeAccessHashes[targetSchool] || {};
      const mergedGrades = Array.from(new Set([...gradeLevels, ...Object.keys(gradeMap)]));

      matrixEl.innerHTML = mergedGrades.map(gName => {
        const digest = gradeMap[gName] || '';
        const shortDigest = digest ? `${digest.slice(0, 12)}...${digest.slice(-6)}` : 'Not set';
        const recordCount = records.filter(
          r => (r.school || 'Main Central High School') === targetSchool && (r.gradeLevel || 'Grade 7') === gName
        ).length;
        return `
          <div class="p-3 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2 shadow-2xs">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <span class="px-2 py-0.5 rounded-md text-[11px] font-extrabold bg-purple-100 text-purple-800">${escapeHtml(gName)}</span>
                <span class="text-[10px] text-slate-400">${recordCount} teacher${recordCount === 1 ? '' : 's'}</span>
              </div>
              <p class="text-[10px] font-mono text-slate-600 mt-1 truncate" title="${escapeHtml(digest)}">SHARON: ${escapeHtml(shortDigest)}</p>
            </div>
            <button
              type="button"
              onclick="quickSelectGradeCodeTarget('${escapeJsString(targetSchool)}', '${escapeJsString(gName)}')"
              class="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition shrink-0"
              title="Set or update access code for ${escapeHtml(targetSchool)} — ${escapeHtml(gName)}"
            >
              Set Code
            </button>
          </div>
        `;
      }).join('');
    }

    function lockAllTeacherSessions() {
      isTeacherUnlocked = false;
      sessionStorage.removeItem(SESSION_KEY_TEACHER_AUTH);
      updateTeacherAccessCodeUI();
      renderTable();
      showToast('Teacher sessions locked. Grade Level access code will be required for Edit/Delete.', 'info');
    }

    function updateTeacherAccessCodeUI() {
      const badge = document.getElementById('teacherCodeStatusBadge');
      const toggleBtn = document.getElementById('toggleTeacherAccessCodeBtn');
      const toggleDot = document.getElementById('toggleTeacherAccessDot');
      const toggleText = document.getElementById('toggleTeacherAccessBtnText');
      const hashPreview = document.getElementById('teacherCodeHashPreview');
      const targetSchoolSelect = document.getElementById('devSchoolAccessTargetSelect');
      const targetGradeSelect = document.getElementById('devGradeAccessTargetSelect');
      const lockPill = document.getElementById('teacherLockPill');
      const lockLabel = document.getElementById('teacherLockLabel');
      const bannerPermBadge = document.getElementById('teacherPermissionBannerBadge');

      const selectedSchool = (targetSchoolSelect && targetSchoolSelect.value) || schools[0] || '';
      const selectedGrade = (targetGradeSelect && targetGradeSelect.value) || gradeLevels[0] || 'Grade 7';
      const activeHash = (schoolGradeAccessHashes[selectedSchool] && schoolGradeAccessHashes[selectedSchool][selectedGrade]) || '';

      renderSchoolGradeCodesMatrix(selectedSchool);

      if (hashPreview) {
        hashPreview.textContent = activeHash
          ? `${selectedSchool} [${selectedGrade}]: ${activeHash.slice(0, 18)}...${activeHash.slice(-8)}`
          : 'Not configured';
      }

      if (teacherCodeEnabled) {
        if (badge) {
          badge.textContent = 'ON (Edit & Delete Active with Grade Code)';
          badge.className = 'px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200';
        }
        if (toggleBtn) {
          toggleBtn.className = 'inline-flex items-center gap-2.5 px-5 py-3 rounded-xl text-xs sm:text-sm font-extrabold transition shadow-md cursor-pointer bg-emerald-600 text-white hover:bg-emerald-700';
        }
        if (toggleDot) {
          toggleDot.className = 'w-3 h-3 rounded-full bg-white animate-pulse';
        }
        if (toggleText) {
          toggleText.textContent = 'Teacher Access Code: ON — Turn OFF';
        }
        if (bannerPermBadge) {
          bannerPermBadge.textContent = isTeacherUnlocked ? 'Add, Edit & Delete Unlocked' : 'Add Active • Edit/Delete Requires Grade Code';
          bannerPermBadge.className = isTeacherUnlocked
            ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800'
            : 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800';
        }
        if (lockPill && activeAuthorizedSchool && activeAuthorizedGradeLevel) {
          lockPill.classList.remove('hidden');
          lockPill.classList.add('inline-flex');
          if (isTeacherUnlocked) {
            lockPill.className = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 transition cursor-pointer';
            lockLabel.textContent = 'Edit/Delete Unlocked';
          } else {
            lockPill.className = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition cursor-pointer';
            lockLabel.textContent = 'Unlock Edit/Delete';
          }
        } else if (lockPill) {
          lockPill.classList.add('hidden');
          lockPill.classList.remove('inline-flex');
        }
      } else {
        if (badge) {
          badge.textContent = 'OFF (Edit & Delete Disabled)';
          badge.className = 'px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-200 text-slate-700';
        }
        if (toggleBtn) {
          toggleBtn.className = 'inline-flex items-center gap-2.5 px-5 py-3 rounded-xl text-xs sm:text-sm font-extrabold transition shadow-md cursor-pointer bg-slate-800 text-white hover:bg-slate-900';
        }
        if (toggleDot) {
          toggleDot.className = 'w-3 h-3 rounded-full bg-slate-400';
        }
        if (toggleText) {
          toggleText.textContent = 'Teacher Access Code: OFF — Turn ON';
        }
        if (bannerPermBadge) {
          bannerPermBadge.textContent = 'Add Active • Edit/Delete Off';
          bannerPermBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700';
        }
        if (lockPill && activeAuthorizedSchool && activeAuthorizedGradeLevel) {
          lockPill.classList.remove('hidden');
          lockPill.classList.add('inline-flex');
          lockPill.className = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200 cursor-default';
          lockLabel.textContent = 'Edit/Delete Off';
        } else if (lockPill) {
          lockPill.classList.add('hidden');
          lockPill.classList.remove('inline-flex');
        }
      }
    }

    function openTeacherCodeModal(actionCallback = null) {
      if (!teacherCodeEnabled) {
        showToast('Edit & Delete are disabled because the Teacher Access Code is turned OFF by the Developer.', 'info');
        return;
      }
      pendingTeacherAction = actionCallback;
      const targetSchoolEl = document.getElementById('modalTargetSchoolName');
      if (targetSchoolEl) {
        targetSchoolEl.textContent = `${activeAuthorizedSchool || 'your school'} (${activeAuthorizedGradeLevel || 'your grade level'})`;
      }
      document.getElementById('teacherAccessCodePromptInput').value = '';
      document.getElementById('teacherCodeError').classList.add('hidden');
      document.getElementById('teacherCodeModal').classList.remove('hidden');
      setTimeout(() => document.getElementById('teacherAccessCodePromptInput').focus(), 50);
    }

    function closeTeacherCodeModal() {
      pendingTeacherAction = null;
      document.getElementById('teacherCodeModal').classList.add('hidden');
    }

    async function verifyTeacherAccessCode(event) {
      event.preventDefault();
      const entered = document.getElementById('teacherAccessCodePromptInput').value;
      const enteredHash = await computeSharonHex(entered);
      const expectedHash = (schoolGradeAccessHashes[activeAuthorizedSchool] && schoolGradeAccessHashes[activeAuthorizedSchool][activeAuthorizedGradeLevel]) || '';

      if (expectedHash && enteredHash === expectedHash) {
        isTeacherUnlocked = true;
        sessionStorage.setItem(SESSION_KEY_TEACHER_AUTH, 'true');
        const callback = pendingTeacherAction;
        closeTeacherCodeModal();
        updateTeacherAccessCodeUI();
        renderTable();
        showToast(`Grade Level Access Code verified for ${activeAuthorizedSchool} (${activeAuthorizedGradeLevel})! Edit & Delete unlocked.`, 'success');
        if (typeof callback === 'function') {
          callback();
        }
      } else {
        document.getElementById('teacherCodeError').classList.remove('hidden');
        document.getElementById('teacherAccessCodePromptInput').focus();
      }
    }

    // =========================================================================
    // MULTI-SCHOOL MANAGEMENT (DEVELOPER CONTROLLED & SAVED TOServer)
    // =========================================================================
    function loadSchoolsFromLocal() {
      const saved = localStorage.getItem(STORAGE_KEY_SCHOOLS);
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            schools = parsed;
            return;
          }
        } catch (e) {}
      }
      schools = [...DEFAULT_SCHOOLS];
      saveSchoolsToLocal();
    }

    function saveSchoolsToLocal() {
      localStorage.setItem(STORAGE_KEY_SCHOOLS, JSON.stringify(schools));
    }

    function renderSchoolSelectors() {
      const portalSchoolSelect = document.getElementById('portalSchoolSelect');
      const formSelect = document.getElementById('schoolSelect');
      const devTargetSelect = document.getElementById('devSchoolAccessTargetSelect');

      const mergedSchools = Array.from(
        new Set([
          ...schools,
          ...records.map(r => r.school).filter(Boolean)
        ])
      );

      if (portalSchoolSelect) {
        const prevPortalSchool = portalSchoolSelect.value;
        portalSchoolSelect.innerHTML = mergedSchools
          .map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`)
          .join('');
        if (prevPortalSchool && mergedSchools.includes(prevPortalSchool)) {
          portalSchoolSelect.value = prevPortalSchool;
        }
      }

      if (formSelect) {
        if (activeAuthorizedSchool) {
          formSelect.innerHTML = `<option value="${escapeHtml(activeAuthorizedSchool)}">${escapeHtml(activeAuthorizedSchool)} (Locked)</option>`;
          formSelect.value = activeAuthorizedSchool;
        } else {
          formSelect.innerHTML = mergedSchools
            .map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`)
            .join('');
        }
      }

      if (devTargetSelect) {
        const prevTarget = devTargetSelect.value;
        devTargetSelect.innerHTML = schools
          .map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`)
          .join('');
        if (prevTarget && schools.includes(prevTarget)) {
          devTargetSelect.value = prevTarget;
        }
      }
    }

    function renderDeveloperSchoolsList() {
      const container = document.getElementById('developerSchoolsList');
      const badge = document.getElementById('schoolCountBadge');
      if (!container || !badge) return;

      badge.textContent = `${schools.length} School${schools.length === 1 ? '' : 's'} Configured`;

      container.innerHTML = schools.map((schoolName, index) => {
        const usageCount = records.filter(r => r.school === schoolName).length;
        const gradeCodesObj = schoolGradeAccessHashes[schoolName] || {};
        const configuredGradesCount = Object.keys(gradeCodesObj).length;
        return `
          <div class="p-3.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2 shadow-sm">
            <div class="min-w-0">
              <p class="text-sm font-bold text-slate-900 truncate" title="${escapeHtml(schoolName)}">${escapeHtml(schoolName)}</p>
              <p class="text-[11px] text-slate-500">${usageCount} teacher record${usageCount === 1 ? '' : 's'}</p>
              <p class="text-[10px] font-semibold text-purple-700 mt-0.5">${configuredGradesCount} distinct Grade Level access codes</p>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onclick="editSchoolName(${index})"
                class="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition"
                title="Rename School"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              </button>
              <button
                type="button"
                onclick="deleteSchool(${index})"
                class="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition"
                title="Remove School"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            </div>
          </div>
        `;
      }).join('');
    }

    async function addNewSchool() {
      if (!isDeveloperAuthenticated) {
        openDevLoginModal();
        return;
      }
      const nameInput = document.getElementById('newSchoolNameInput');
      const codeInput = document.getElementById('newSchoolAccessCodeInput');
      const name = nameInput.value.trim();
      const rawPrefix = codeInput.value.trim();

      if (!name) {
        showToast('Please enter a School parent name.', 'error');
        nameInput.focus();
        return;
      }
      if (!rawPrefix) {
        showToast('Please enter a Base Prefix to generate unique per-grade access codes for this School.', 'error');
        codeInput.focus();
        return;
      }
      if (schools.some(s => s.toLowerCase() === name.toLowerCase())) {
        showToast(`"${name}" is already in the School list.`, 'error');
        return;
      }

      const perGradeHashes = {};
      for (const gName of gradeLevels) {
        const gradeToken = gName.replace(/\s+/g, '').toUpperCase();
        const uniquePlain = `${rawPrefix}-${gradeToken}`;
        const digest = await computeSharonHex(uniquePlain);

        for (const existingSchool of Object.keys(schoolGradeAccessHashes)) {
          const existingMap = schoolGradeAccessHashes[existingSchool] || {};
          for (const existingGrade of Object.keys(existingMap)) {
            if (existingMap[existingGrade] === digest) {
              showToast(`Prefix collision with ${existingSchool} (${existingGrade}). Please use a different School Base Prefix.`, 'error');
              codeInput.focus();
              return;
            }
          }
        }
        perGradeHashes[gName] = digest;
      }

      schools.push(name);
      schoolGradeAccessHashes[name] = perGradeHashes;
      saveSchoolsToLocal();
      saveSchoolGradeAccessHashesToLocal();

      nameInput.value = '';
      codeInput.value = '';
      renderDeveloperSchoolsList();
      renderSchoolSelectors();
      updateTeacherAccessCodeUI();
      await syncAllAccessCodesToGoogleSheet(false);
      showToast(`School "${name}" created with distinct access codes for all ${gradeLevels.length} Grade Levels & saved toServer.`, 'success');
    }

    async function editSchoolName(index) {
      if (!isDeveloperAuthenticated) {
        openDevLoginModal();
        return;
      }
      const oldName = schools[index];
      const updatedName = prompt('Rename School (Parent Category):', oldName);
      if (!updatedName || !updatedName.trim() || updatedName.trim() === oldName) return;

      const cleanNewName = updatedName.trim();
      schools[index] = cleanNewName;
      if (schoolGradeAccessHashes[oldName]) {
        schoolGradeAccessHashes[cleanNewName] = schoolGradeAccessHashes[oldName];
        delete schoolGradeAccessHashes[oldName];
      }
      if (activeAuthorizedSchool === oldName) {
        activeAuthorizedSchool = cleanNewName;
        sessionStorage.setItem(SESSION_KEY_ACTIVE_SCHOOL, cleanNewName);
      }
      records = records.map(r => r.school === oldName ? { ...r, school: cleanNewName } : r);
      saveSchoolsToLocal();
      saveSchoolGradeAccessHashesToLocal();
      saveToLocalStorage();
      renderDeveloperSchoolsList();
      renderSchoolSelectors();
      renderTable();
      await syncAllAccessCodesToGoogleSheet(false);
      showToast(`Renamed school to "${cleanNewName}" and updatedServer.`, 'success');
    }

    async function deleteSchool(index) {
      if (!isDeveloperAuthenticated) {
        openDevLoginModal();
        return;
      }
      if (schools.length <= 1) {
        showToast('At least one School category must remain active.', 'error');
        return;
      }
      const removed = schools[index];
      schools.splice(index, 1);
      delete schoolGradeAccessHashes[removed];
      if (activeAuthorizedSchool === removed) {
        activeAuthorizedSchool = '';
        sessionStorage.removeItem(SESSION_KEY_ACTIVE_SCHOOL);
      }
      saveSchoolsToLocal();
      saveSchoolGradeAccessHashesToLocal();
      renderDeveloperSchoolsList();
      renderSchoolSelectors();
      updateTeacherAccessCodeUI();
      await syncAllAccessCodesToGoogleSheet(false);
      showToast(`Removed "${removed}" and updatedServer.`, 'info');
    }

    async function syncAllAccessCodesToGoogleSheet(showFeedback = false) {
      if (!scriptUrl || forceLocalDemo) {
        localStorage.setItem(STORAGE_KEY_PENDING_CODE_SYNC, 'true');
        updateAccessCodeSheetSyncBadge('demo', 'Local Demo Mode (Not Connected)');
        if (showFeedback) {
          showToast('Local Demo Mode active. Connect aServer Web App URL below to sync access codes.', 'info');
        }
        return false;
      }

      updateAccessCodeSheetSyncBadge('syncing', 'Saving toServer...');
      try {
        await ensureSchoolGradeAccessHashesInitialized();
        const response = await fetch(scriptUrl, {
          method: 'POST',
          redirect: 'follow',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'saveAccessCodes',
            schools,
            schoolGradeCodes: schoolGradeAccessHashes,
            gradeLevels,
            teacherCodeEnabled
          })
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const rawText = await response.text();
        if (rawText.trim().startsWith('<')) {
          throw new Error('Server returned HTML instead of JSON. Check Web App deployment permissions.');
        }

        const resJson = JSON.parse(rawText);
        if (resJson.status === 'error') {
          throw new Error(resJson.message || 'Server returned an error');
        }

        localStorage.removeItem(STORAGE_KEY_PENDING_CODE_SYNC);
        const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        updateAccessCodeSheetSyncBadge('saved', `Saved to Sheet (${nowStr})`);
        if (showFeedback) {
          const totalCodes = Object.values(schoolGradeAccessHashes).reduce((acc, gMap) => acc + Object.keys(gMap || {}).length, 0);
          showToast(`Successfully saved all ${totalCodes} School & Grade Level Teacher Access Codes toServer!`, 'success');
        }
        return true;
      } catch (err) {
        console.warn('Could not sync schools & per-grade access codes toServer:', err);
        localStorage.setItem(STORAGE_KEY_PENDING_CODE_SYNC, 'true');
        updateAccessCodeSheetSyncBadge('error', 'Queued for Retry');
        if (showFeedback) {
          showToast(`Could not save access codes toServer: ${err.message}`, 'error');
        }
        return false;
      }
    }

    async function upsertSingleAccessCodeToGoogleSheet(schoolName, gradeLevelName, accessCodeHash) {
      if (!scriptUrl || forceLocalDemo) {
        localStorage.setItem(STORAGE_KEY_PENDING_CODE_SYNC, 'true');
        updateAccessCodeSheetSyncBadge('demo', 'Local Demo Mode');
        return false;
      }

      updateAccessCodeSheetSyncBadge('syncing', 'Saving Code to Sheet...');
      try {
        const response = await fetch(scriptUrl, {
          method: 'POST',
          redirect: 'follow',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'upsertSingleAccessCode',
            school: schoolName,
            gradeLevel: gradeLevelName,
            accessCodeHash,
            teacherCodeEnabled
          })
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const rawText = await response.text();
        if (rawText.trim().startsWith('<')) {
          throw new Error('Server returned HTML instead of JSON.');
        }

        const resJson = JSON.parse(rawText);
        if (resJson.status === 'error') {
          return await syncAllAccessCodesToGoogleSheet(false);
        }

        await syncAllAccessCodesToGoogleSheet(false);
        return true;
      } catch (err) {
        console.warn('Single access code upsert fallback triggered:', err);
        return await syncAllAccessCodesToGoogleSheet(false);
      }
    }

    // =========================================================================
    // SUBJECT TAG BUILDER LOGIC
    // =========================================================================
    function addSubjectFromInput() {
      const input = document.getElementById('subjectInput');
      const parts = input.value.split(',').map(s => s.trim()).filter(Boolean);
      if (parts.length === 0) return;

      parts.forEach(subj => {
        if (!currentSubjects.some(s => normalizeTerm(s) === normalizeTerm(subj))) {
          currentSubjects.push(subj);
        }
      });
      input.value = '';
      renderSubjectTags();
    }

    function quickAddSubject(subjectName) {
      if (!currentSubjects.some(s => normalizeTerm(s) === normalizeTerm(subjectName))) {
        currentSubjects.push(subjectName);
        renderSubjectTags();
        showToast(`Added "${subjectName}"`, 'info');
      } else {
        showToast(`"${subjectName}" is already selected.`, 'info');
      }
    }

    function removeSubjectTag(index) {
      currentSubjects.splice(index, 1);
      renderSubjectTags();
    }

    function renderSubjectTags() {
      const container = document.getElementById('subjectTagsList');
      const counterBadge = document.getElementById('subjectCounterBadge');
      if (counterBadge) {
        counterBadge.textContent = `${currentSubjects.length} selected`;
      }
      container.innerHTML = currentSubjects.map((subj, idx) => `
        <span class="subject-chip inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
          ${escapeHtml(subj)}
          <button type="button" onclick="removeSubjectTag(${idx})" class="text-indigo-400 hover:text-indigo-900 focus:outline-none font-bold" title="Remove ${escapeHtml(subj)}">
            &times;
          </button>
        </span>
      `).join('');
    }

    // =========================================================================
    // FLEXIBLE MULTI-SECTION TAG BUILDER & NORMALIZATION HELPERS
    // =========================================================================
    function normalizeTerm(term) {
      return String(term || '').trim().replace(/\s+/g, ' ').toLowerCase();
    }

    function parseSectionsArray(sectionField) {
      if (Array.isArray(sectionField)) {
        return sectionField.map(s => String(s).trim()).filter(Boolean);
      }
      return String(sectionField || '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
    }

    function addSectionFromInput() {
      const input = document.getElementById('sectionInput');
      const parts = input.value.split(',').map(s => s.trim()).filter(Boolean);
      if (parts.length === 0) return;

      parts.forEach(sec => {
        if (!currentSections.some(existing => normalizeTerm(existing) === normalizeTerm(sec))) {
          currentSections.push(sec);
        }
      });
      input.value = '';
      renderSectionTags();
    }

    function quickPickSection(sectionName) {
      if (!currentSections.some(s => normalizeTerm(s) === normalizeTerm(sectionName))) {
        currentSections.push(sectionName);
        renderSectionTags();
        showToast(`Added section "${sectionName}"`, 'info');
      } else {
        showToast(`Section "${sectionName}" is already selected.`, 'info');
      }
    }

    function removeSectionTag(index) {
      currentSections.splice(index, 1);
      renderSectionTags();
    }

    function renderSectionTags() {
      const container = document.getElementById('sectionTagsList');
      const counterBadge = document.getElementById('sectionCounterBadge');
      if (counterBadge) {
        counterBadge.textContent = `${currentSections.length} selected`;
      }
      if (!container) return;
      container.innerHTML = currentSections.map((sec, idx) => `
        <span class="subject-chip inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
          ${escapeHtml(sec)}
          <button type="button" onclick="removeSectionTag(${idx})" class="text-emerald-500 hover:text-emerald-900 focus:outline-none font-bold" title="Remove ${escapeHtml(sec)}">
            &times;
          </button>
        </span>
      `).join('');
    }

    // =========================================================================
    // FORM SUBMISSION (CREATE & UPDATE LOCKED TO SCHOOL & SINGLE GRADE LEVEL)
    // =========================================================================
    async function handleFormSubmit(event) {
      event.preventDefault();

      if (!activeAuthorizedSchool || !activeAuthorizedGradeLevel) {
        showToast('Please select your School, 1 Grade Level Category, and enter that Grade Level access code first.', 'error');
        applyPortalViewState();
        return;
      }

      // Commit any typed subjects or comma-separated sections still in the inputs
      addSubjectFromInput();
      addSectionFromInput();

      const idInput = document.getElementById('recordId').value.trim();
      const school = activeAuthorizedSchool;
      const gradeLevel = activeAuthorizedGradeLevel;
      const teacher = document.getElementById('teacherName').value.trim();

      if (!school || !gradeLevel || !teacher) {
        showToast('Please complete Teacher Name.', 'error');
        document.getElementById('teacherName').focus();
        return;
      }

      if (currentSubjects.length === 0) {
        showToast('Please select or type at least one subject.', 'error');
        document.getElementById('subjectInput').focus();
        return;
      }

      if (currentSections.length === 0) {
        showToast('Please select or type at least one section.', 'error');
        document.getElementById('sectionInput').focus();
        return;
      }

      const section = currentSections.join(', ');

      // Guard updates if Teacher Access Code is OFF or locked
      if (idInput) {
        if (!teacherCodeEnabled) {
          showToast('Editing records is disabled while the Teacher Access Code is OFF.', 'error');
          resetFormMode();
          return;
        }
        if (!isTeacherUnlocked) {
          openTeacherCodeModal(() => handleFormSubmit(event));
          return;
        }
      }

      const isEditing = Boolean(idInput);
      const recordObj = {
        id: isEditing ? idInput : 'TCH-' + Date.now().toString().slice(-6),
        school,
        gradeLevel,
        teacher,
        subjects: [...currentSubjects],
        section,
        updatedAt: formatTimestamp(new Date())
      };

      setSubmitLoading(true);

      if (isEditing) {
        const idx = records.findIndex(r => r.id === recordObj.id);
        if (idx !== -1) records[idx] = recordObj;
      } else {
        records.unshift(recordObj);
      }

      saveToLocalStorage();
      renderSchoolSelectors();
      renderGradeLevelSelectors();
      renderDeveloperSchoolsList();
      renderDeveloperGradeLevelsList();
      updateAlignedBannerLabels();
      renderTable();

      if (scriptUrl && !forceLocalDemo) {
        try {
          await sendMutationToServer(isEditing ? 'update' : 'create', recordObj);
          showToast(
            isEditing
              ? `Updated ${recordObj.teacher} (${currentSections.length} section entry/entries) on Server!`
              : `Saved ${recordObj.teacher} (${currentSections.length} section entry/entries) to Server!`,
            'success'
          );
          updateLastSyncTime();
        } catch (err) {
          showToast(`Saved locally, but Server sync failed: ${err.message}`, 'error');
        }
      } else {
        showToast(
          isEditing
            ? `Updated ${recordObj.teacher} (${currentSections.length} section entry/entries) in Local Demo Mode.`
            : `Added ${recordObj.teacher} (${currentSections.length} section entry/entries) in Local Demo Mode.`,
          'success'
        );
        updateLastSyncTime();
      }

      setSubmitLoading(false);
      resetFormMode();
    }

    function startEditRecord(id) {
      if (!teacherCodeEnabled) {
        showToast('Edit Record is disabled because Teacher Access Code is turned OFF by the Developer.', 'error');
        return;
      }
      if (!isTeacherUnlocked) {
        openTeacherCodeModal(() => startEditRecord(id));
        return;
      }

      const rec = records.find(
        r => r.id === id &&
             r.school === activeAuthorizedSchool &&
             (r.gradeLevel || 'Grade 7') === activeAuthorizedGradeLevel
      );
      if (!rec) return;

      document.getElementById('recordId').value = rec.id;
      document.getElementById('schoolSelect').value = activeAuthorizedSchool;
      document.getElementById('gradeLevelSelect').value = activeAuthorizedGradeLevel;
      document.getElementById('teacherName').value = rec.teacher;
      document.getElementById('sectionInput').value = '';
      currentSubjects = [...rec.subjects];
      currentSections = parseSectionsArray(rec.section);
      renderSubjectTags();
      renderSectionTags();

      document.getElementById('formModeBadge').textContent = `Editing ${rec.id}`;
      document.getElementById('formModeBadge').className = 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800';
      document.getElementById('formTitle').textContent = 'Update Teacher Record';
      document.getElementById('submitBtnText').textContent = 'Update in Server';
      document.getElementById('submitBtn').className = 'flex-1 inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 shadow-md shadow-amber-500/20 active:scale-[0.99] transition';
      document.getElementById('cancelEditBtn').classList.remove('hidden');

      document.getElementById('teacherName').scrollIntoView({ behavior: 'smooth', block: 'center' });
      document.getElementById('teacherName').focus();
    }

    function resetFormMode() {
      document.getElementById('teacherForm').reset();
      document.getElementById('recordId').value = '';
      if (activeAuthorizedSchool) {
        document.getElementById('schoolSelect').value = activeAuthorizedSchool;
      } else if (schools.length > 0) {
        document.getElementById('schoolSelect').value = schools[0];
      }
      if (activeAuthorizedGradeLevel) {
        document.getElementById('gradeLevelSelect').value = activeAuthorizedGradeLevel;
      } else if (gradeLevels.length > 0) {
        document.getElementById('gradeLevelSelect').value = gradeLevels[0];
      }
      currentSubjects = [];
      currentSections = [];
      renderSubjectTags();
      renderSectionTags();

      document.getElementById('formModeBadge').textContent = 'Step 1 • New Record';
      document.getElementById('formModeBadge').className = 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-700';
      document.getElementById('formTitle').textContent = 'Add Teacher Assignment';
      document.getElementById('submitBtnText').textContent = 'Save to Server';
      document.getElementById('submitBtn').className = 'flex-1 inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 shadow-md shadow-indigo-600/20 active:scale-[0.99] transition';
      document.getElementById('cancelEditBtn').classList.add('hidden');
    }

    // =========================================================================
    // DELETE RECORD FLOW
    // =========================================================================
    function promptDeleteRecord(id) {
      if (!teacherCodeEnabled) {
        showToast('Delete Record is disabled because Teacher Access Code is turned OFF by the Developer.', 'error');
        return;
      }
      if (!isTeacherUnlocked) {
        openTeacherCodeModal(() => promptDeleteRecord(id));
        return;
      }

      const rec = records.find(
        r => r.id === id &&
             r.school === activeAuthorizedSchool &&
             (r.gradeLevel || 'Grade 7') === activeAuthorizedGradeLevel
      );
      if (!rec) return;
      pendingDeleteId = id;
      document.getElementById('deleteTargetName').textContent = `${rec.teacher} (${rec.gradeLevel || activeAuthorizedGradeLevel} — ${rec.section})`;
      document.getElementById('deleteModal').classList.remove('hidden');
    }

    function closeDeleteModal() {
      pendingDeleteId = null;
      document.getElementById('deleteModal').classList.add('hidden');
    }

    async function confirmDeleteRecord() {
      if (!pendingDeleteId) return;
      if (!teacherCodeEnabled || !isTeacherUnlocked) {
        closeDeleteModal();
        showToast('Unauthorized delete attempt blocked.', 'error');
        return;
      }

      const targetId = pendingDeleteId;
      const targetRec = records.find(r => r.id === targetId);
      closeDeleteModal();

      records = records.filter(r => r.id !== targetId);
      saveToLocalStorage();
      renderSchoolSelectors();
      renderDeveloperSchoolsList();
      renderDeveloperGradeLevelsList();
      renderTable();

      if (document.getElementById('recordId').value === targetId) {
        resetFormMode();
      }

      if (scriptUrl && !forceLocalDemo) {
        try {
          await sendMutationToServer('delete', { id: targetId });
          showToast(`Deleted ${targetRec ? targetRec.teacher : targetId} from Server.`, 'info');
          updateLastSyncTime();
        } catch (err) {
          showToast(`Deleted locally, but Server sync failed: ${err.message}`, 'error');
        }
      } else {
        showToast(`Deleted ${targetRec ? targetRec.teacher : targetId} from Local Demo Mode.`, 'info');
      }
    }

    // =========================================================================
    // SERVER (Server DATA BASE WEB APP) SYNC ENGINE
    // =========================================================================
    async function syncFromServer(silent = false) {
      if (!scriptUrl || forceLocalDemo) {
        loadFromLocalStorage();
        if (!silent) {
          showToast('In Local Demo Mode. Configure a Data base URL on the Developer Page to sync with Server.', 'info');
        }
        return;
      }

      const refreshIcon = document.getElementById('refreshIcon');
      refreshIcon.classList.add('animate-spin');
      updateConnectionUI('syncing', 'Syncing with Server...');

      try {
        const response = await fetch(scriptUrl, {
          method: 'GET',
          redirect: 'follow'
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const rawText = await response.text();
        if (rawText.trim().startsWith('<')) {
          throw new Error('Server returned HTML instead of JSON. Verify Web App access is set to Anyone.');
        }

        const result = JSON.parse(rawText);
        const incomingArray = Array.isArray(result)
          ? result
          : (result && Array.isArray(result.records) ? result.records : null);

        if (incomingArray) {
          records = incomingArray.map((item, idx) => {
            const rawSection = Array.isArray(item.section)
              ? item.section.join(', ')
              : String(item.section || item.Section || '');
            let inferredGrade = String(item.gradeLevel || item['Grade Level'] || '');
            if (!inferredGrade) {
              const gradeMatch = rawSection.match(/(Grade\s*\d+|Kinder)/i);
              inferredGrade = gradeMatch ? gradeMatch[1] : (gradeLevels[0] || 'Grade 7');
            }
            return {
              id: String(item.id || item.ID || `TCH-${1000 + idx}`),
              school: String(item.school || item.School || schools[0] || 'Main Central High School'),
              gradeLevel: inferredGrade,
              teacher: String(item.teacher || item.name || item['Teacher Name'] || ''),
              subjects: Array.isArray(item.subjects)
                ? item.subjects
                : String(item.subjects || item.Subjects || '').split(',').map(s => s.trim()).filter(Boolean),
              section: rawSection,
              updatedAt: String(item.updatedAt || item['Updated At'] || formatTimestamp(new Date()))
            };
          });

          if (result && Array.isArray(result.schools) && result.schools.length > 0) {
            schools = Array.from(new Set([...result.schools, ...records.map(r => r.school).filter(Boolean)]));
            saveSchoolsToLocal();
          } else {
            const recordSchools = records.map(r => r.school).filter(Boolean);
            if (recordSchools.length > 0) {
              schools = Array.from(new Set([...schools, ...recordSchools]));
              saveSchoolsToLocal();
            }
          }

          if (result && Array.isArray(result.gradeLevels) && result.gradeLevels.length > 0) {
            gradeLevels = Array.from(new Set([...result.gradeLevels, ...records.map(r => r.gradeLevel).filter(Boolean)]));
            saveGradeLevelsToLocal();
          }

          let sheetHasCodes = false;
          if (result && result.schoolGradeCodes && typeof result.schoolGradeCodes === 'object') {
            Object.keys(result.schoolGradeCodes).forEach(sName => {
              if (result.schoolGradeCodes[sName] && typeof result.schoolGradeCodes[sName] === 'object') {
                if (Object.keys(result.schoolGradeCodes[sName]).length > 0) {
                  sheetHasCodes = true;
                }
                schoolGradeAccessHashes[sName] = {
                  ...(schoolGradeAccessHashes[sName] || {}),
                  ...result.schoolGradeCodes[sName]
                };
              }
            });
            saveSchoolGradeAccessHashesToLocal();
          }

          if (result && typeof result.teacherCodeEnabled === 'boolean') {
            teacherCodeEnabled = result.teacherCodeEnabled;
            localStorage.setItem(STORAGE_KEY_TEACHER_CODE_ENABLED, String(teacherCodeEnabled));
          }

          await ensureSchoolGradeAccessHashesInitialized();

          if (!sheetHasCodes) {
            await syncAllAccessCodesToGoogleSheet(false);
          } else {
            const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            updateAccessCodeSheetSyncBadge('saved', `Loaded from Sheet (${nowStr})`);
          }

          saveToLocalStorage();
          renderSchoolSelectors();
          renderGradeLevelSelectors();
          renderDeveloperSchoolsList();
          renderDeveloperGradeLevelsList();
          updateTeacherAccessCodeUI();
          renderTable();
          updateConnectionUI('connected', 'Connected to Server');
          updateLastSyncTime();
          if (!silent) {
            const alignedCount = getAlignedSchoolAndGradeRecords().length;
            showToast(`Synced ${alignedCount} aligned record(s) & access codes fromServer!`, 'success');
          }
        } else {
          throw new Error(result.message || 'Invalid JSON response from Data base');
        }
      } catch (err) {
        console.error(err);
        updateConnectionUI('error', 'Sync Error (Using Local Cache)');
        loadFromLocalStorage();
        if (!silent) {
          showToast(`Could not reach Server: ${err.message}`, 'error');
        }
      } finally {
        refreshIcon.classList.remove('animate-spin');
      }
    }

    async function sendMutationToServer(action, dataObj) {
      const payload = action === 'delete'
        ? { action: 'delete', id: dataObj.id }
        : { action, data: dataObj };

      const response = await fetch(scriptUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8'
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const rawText = await response.text();
      if (rawText.trim().startsWith('<')) {
        throw new Error('Server returned HTML instead of JSON. Check Web App deployment permissions.');
      }

      const resJson = JSON.parse(rawText);
      if (resJson.status === 'error') {
        throw new Error(resJson.message || 'Data base returned an error');
      }
      updateConnectionUI('connected', 'Connected to Server');
      return resJson;
    }

    // =========================================================================
    // DEVELOPER CONFIGURATION & LOCAL STORAGE
    // =========================================================================
    function saveScriptUrl() {
      const val = document.getElementById('scriptUrlInput').value.trim();
      scriptUrl = val;
      document.getElementById('modalScriptUrlInput').value = val;

      if (val) {
        forceLocalDemo = false;
        localStorage.removeItem(STORAGE_KEY_DEMO_FLAG);
        localStorage.setItem(STORAGE_KEY_URL, val);
        syncFromServer();
      } else {
        activateLocalDemoMode();
      }
    }

    function resetToEmbeddedDatabaseUrl() {
      forceLocalDemo = false;
      localStorage.removeItem(STORAGE_KEY_DEMO_FLAG);
      scriptUrl = EMBEDDED_DATABASE_URL;
      localStorage.setItem(STORAGE_KEY_URL, EMBEDDED_DATABASE_URL);
      document.getElementById('scriptUrlInput').value = EMBEDDED_DATABASE_URL;
      document.getElementById('modalScriptUrlInput').value = EMBEDDED_DATABASE_URL;
      syncFromServer();
      showToast('Restored embedded Data base Web App URL.', 'success');
    }

    function activateLocalDemoMode() {
      forceLocalDemo = true;
      scriptUrl = '';
      localStorage.setItem(STORAGE_KEY_DEMO_FLAG, 'true');
      localStorage.removeItem(STORAGE_KEY_URL);
      updateConnectionUI('demo', 'Local Demo Mode');
      updateAccessCodeSheetSyncBadge('demo', 'Local Demo Mode');
      loadFromLocalStorage();
      showToast('Switched to Local Demo Mode. Changes are stored locally in this browser.', 'info');
    }

    function testAndSaveFromModal() {
      const val = document.getElementById('modalScriptUrlInput').value.trim();
      if (!val) {
        showToast('Please paste a valid Data base Web App URL first.', 'error');
        return;
      }
      document.getElementById('scriptUrlInput').value = val;
      saveScriptUrl();
    }

    function loadFromLocalStorage() {
      const saved = localStorage.getItem(STORAGE_KEY_RECORDS);
      if (saved) {
        try {
          records = JSON.parse(saved);
        } catch {
          records = [...SAMPLE_RECORDS];
        }
      } else {
        records = [...SAMPLE_RECORDS];
        saveToLocalStorage();
      }
      renderSchoolSelectors();
      renderGradeLevelSelectors();
      renderDeveloperSchoolsList();
      renderDeveloperGradeLevelsList();
      renderTable();
    }

    function saveToLocalStorage() {
      localStorage.setItem(STORAGE_KEY_RECORDS, JSON.stringify(records));
    }

    function restoreSampleDemoData() {
      records = [...SAMPLE_RECORDS];
      saveToLocalStorage();
      renderSchoolSelectors();
      renderGradeLevelSelectors();
      renderDeveloperSchoolsList();
      renderDeveloperGradeLevelsList();
      renderTable();
      showToast('Sample demo records restored.', 'success');
    }

    // =========================================================================
    // TABLE & CARD RENDERING, FILTERING & DEDUPLICATED STATS
    // =========================================================================
    function getAlignedSchoolAndGradeRecords() {
      if (!activeAuthorizedSchool || !activeAuthorizedGradeLevel) return [];
      return records.filter(rec => {
        const recSchool = rec.school || 'Main Central High School';
        const recGrade = rec.gradeLevel || 'Grade 7';
        return recSchool === activeAuthorizedSchool && recGrade === activeAuthorizedGradeLevel;
      });
    }

    function renderTable() {
      const tbody = document.getElementById('recordsTableBody');
      const cardsContainer = document.getElementById('cardsViewContainer');
      const emptyState = document.getElementById('emptyState');
      const queryInput = document.getElementById('searchInput');
      const clearSearchBtn = document.getElementById('clearSearchBtn');
      const visibleCountPill = document.getElementById('visibleCountPill');

      const query = queryInput.value.toLowerCase().trim();
      const selectedSection = document.getElementById('sectionFilter').value;

      if (clearSearchBtn) {
        if (query || selectedSection !== 'ALL') {
          clearSearchBtn.classList.remove('hidden');
        } else {
          clearSearchBtn.classList.add('hidden');
        }
      }

      const alignedRecords = getAlignedSchoolAndGradeRecords();

      updateSectionFilterDropdown(alignedRecords);
      updateDashboardStats(alignedRecords);

      const filtered = alignedRecords.filter(rec => {
        const recSchool = rec.school || 'Main Central High School';
        const recGrade = rec.gradeLevel || 'Grade 7';
        const recSections = parseSectionsArray(rec.section);
        const matchesSection =
          selectedSection === 'ALL' ||
          recSections.some(sec => normalizeTerm(sec) === normalizeTerm(selectedSection));
        const matchesQuery =
          !query ||
          recSchool.toLowerCase().includes(query) ||
          recGrade.toLowerCase().includes(query) ||
          rec.teacher.toLowerCase().includes(query) ||
          recSections.some(sec => sec.toLowerCase().includes(query)) ||
          rec.subjects.some(s => s.toLowerCase().includes(query));
        return matchesSection && matchesQuery;
      });

      if (visibleCountPill) {
        const uniqueFilteredTeachers = new Set(
          filtered.map(r => normalizeTerm(r.teacher)).filter(Boolean)
        );
        const uniqueFilteredSections = new Set(
          filtered.flatMap(r => parseSectionsArray(r.section).map(sec => normalizeTerm(sec))).filter(Boolean)
        );
        visibleCountPill.textContent = `${uniqueFilteredTeachers.size} teacher${uniqueFilteredTeachers.size === 1 ? '' : 's'} • ${uniqueFilteredSections.size} section${uniqueFilteredSections.size === 1 ? '' : 's'}`;
      }

      if (filtered.length === 0) {
        tbody.innerHTML = '';
        if (cardsContainer) cardsContainer.innerHTML = '';
        emptyState.classList.remove('hidden');
        return;
      }

      emptyState.classList.add('hidden');

      const isEditDeleteEnabled = Boolean(teacherCodeEnabled);
      const editBtnClasses = isEditDeleteEnabled
        ? 'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition cursor-pointer'
        : 'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-400 bg-slate-100 cursor-not-allowed opacity-60';
      const deleteBtnClasses = isEditDeleteEnabled
        ? 'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 transition cursor-pointer'
        : 'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-400 bg-slate-100 cursor-not-allowed opacity-60';
      const editTitle = isEditDeleteEnabled
        ? (isTeacherUnlocked ? 'Edit Record' : 'Enter Grade Level Access Code to Edit Record')
        : 'Edit Record is disabled (Teacher Access Code is OFF)';
      const deleteTitle = isEditDeleteEnabled
        ? (isTeacherUnlocked ? 'Delete Record' : 'Enter Grade Level Access Code to Delete Record')
        : 'Delete Record is disabled (Teacher Access Code is OFF)';

      // Render Table Rows
      tbody.innerHTML = filtered.map(rec => {
        const initials = getInitials(rec.teacher);
        const recSchool = rec.school || 'Main Central High School';
        const recGrade = rec.gradeLevel || 'Grade 7';
        const subjectBadges = rec.subjects.map(subj => `
          <span class="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-100">
            ${escapeHtml(subj)}
          </span>
        `).join('');
        const sectionBadges = parseSectionsArray(rec.section).map(sec => `
          <span class="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
            ${escapeHtml(sec)}
          </span>
        `).join('');
        const shortUpdated = formatShortUpdated(rec.updatedAt);

        return `
          <tr class="row-enter hover:bg-indigo-50/30 transition group">
            <td class="py-3.5 px-5">
              <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 text-white text-xs font-bold flex items-center justify-center shrink-0 shadow-sm">
                  ${escapeHtml(initials)}
                </div>
                <div>
                  <div class="flex flex-wrap items-center gap-1 mb-0.5">
                    <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                      ${escapeHtml(recSchool)}
                    </span>
                    <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                      ${escapeHtml(recGrade)}
                    </span>
                  </div>
                  <div class="font-bold text-slate-900">${escapeHtml(rec.teacher)}</div>
                  <div class="text-[11px] font-mono text-slate-400">${escapeHtml(rec.id)}</div>
                </div>
              </div>
            </td>
            <td class="py-3.5 px-4">
              <div class="flex flex-wrap gap-1.5 max-w-xs">
                ${subjectBadges}
              </div>
            </td>
            <td class="py-3.5 px-4">
              <div class="flex flex-wrap gap-1.5 max-w-xs">
                ${sectionBadges}
              </div>
            </td>
            <td class="py-3.5 px-3 whitespace-nowrap">
              <span
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100/90 text-slate-500 text-[11px] font-medium border border-slate-200/70"
                title="Last updated: ${escapeHtml(rec.updatedAt || 'Now')}"
              >
                <svg class="w-3 h-3 text-slate-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                ${escapeHtml(shortUpdated)}
              </span>
            </td>
            <td class="py-3.5 px-5 text-right whitespace-nowrap">
              <div class="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  ${isEditDeleteEnabled ? '' : 'disabled'}
                  onclick="startEditRecord('${escapeJsString(rec.id)}')"
                  class="${editBtnClasses}"
                  title="${editTitle}"
                >
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  ${isEditDeleteEnabled ? '' : 'disabled'}
                  onclick="promptDeleteRecord('${escapeJsString(rec.id)}')"
                  class="${deleteBtnClasses}"
                  title="${deleteTitle}"
                >
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                  <span>Delete</span>
                </button>
              </div>
            </td>
          </tr>
        `;
      }).join('');

      // Render Teacher Cards View
      if (cardsContainer) {
        cardsContainer.innerHTML = filtered.map(rec => {
          const initials = getInitials(rec.teacher);
          const recGrade = rec.gradeLevel || 'Grade 7';
          const subjectBadges = rec.subjects.map(subj => `
            <span class="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-100">
              ${escapeHtml(subj)}
            </span>
          `).join('');
          const sectionBadges = parseSectionsArray(rec.section).map(sec => `
            <span class="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
              ${escapeHtml(sec)}
            </span>
          `).join('');
          const shortUpdated = formatShortUpdated(rec.updatedAt);

          return `
            <div class="row-enter p-4 rounded-2xl bg-white border border-slate-200 hover:border-indigo-300 shadow-xs flex flex-col justify-between gap-3 transition">
              <div class="space-y-2.5">
                <div class="flex items-start justify-between gap-2">
                  <div class="flex items-center gap-3">
                    <div class="w-10 h-10 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                      ${escapeHtml(initials)}
                    </div>
                    <div>
                      <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200 mb-0.5">
                        ${escapeHtml(recGrade)}
                      </span>
                      <h3 class="font-bold text-slate-900 text-sm">${escapeHtml(rec.teacher)}</h3>
                      <p class="text-[11px] font-mono text-slate-400">${escapeHtml(rec.id)}</p>
                    </div>
                  </div>
                </div>
                <div class="flex flex-wrap gap-1.5 pt-1">
                  ${subjectBadges}
                </div>
                <div class="flex flex-wrap gap-1.5">
                  ${sectionBadges}
                </div>
              </div>

              <div class="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                <span
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100/90 text-slate-500 text-[11px] font-medium border border-slate-200/70"
                  title="Last updated: ${escapeHtml(rec.updatedAt || 'Now')}"
                >
                  <svg class="w-3 h-3 text-slate-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  ${escapeHtml(shortUpdated)}
                </span>
                <div class="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    ${isEditDeleteEnabled ? '' : 'disabled'}
                    onclick="startEditRecord('${escapeJsString(rec.id)}')"
                    class="${editBtnClasses}"
                    title="${editTitle}"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    ${isEditDeleteEnabled ? '' : 'disabled'}
                    onclick="promptDeleteRecord('${escapeJsString(rec.id)}')"
                    class="${deleteBtnClasses}"
                    title="${deleteTitle}"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          `;
        }).join('');
      }
    }

    function updateSectionFilterDropdown(alignedRecords) {
      const select = document.getElementById('sectionFilter');
      const currentVal = select.value;

      // Deduplicate sections case-insensitively while preserving first-seen display label
      const uniqueSectionMap = new Map();
      alignedRecords.forEach(r => {
        parseSectionsArray(r.section).forEach(sec => {
          const key = normalizeTerm(sec);
          if (key && !uniqueSectionMap.has(key)) {
            uniqueSectionMap.set(key, sec.trim());
          }
        });
      });

      const uniqueSections = Array.from(uniqueSectionMap.values()).sort((a, b) => a.localeCompare(b));

      select.innerHTML = `<option value="ALL">All Sections (${uniqueSections.length})</option>` +
        uniqueSections.map(sec => `<option value="${escapeHtml(sec)}">${escapeHtml(sec)}</option>`).join('');

      if (uniqueSections.some(sec => normalizeTerm(sec) === normalizeTerm(currentVal))) {
        const matched = uniqueSections.find(sec => normalizeTerm(sec) === normalizeTerm(currentVal));
        select.value = matched;
      }
    }

    function updateDashboardStats(alignedRecords) {
      // Prevent redundant counting: duplicate teacher names, subjects, and sections are counted as 1
      const uniqueTeachers = new Set();
      const uniqueSubjects = new Set();
      const uniqueSections = new Set();

      alignedRecords.forEach(r => {
        const teacherKey = normalizeTerm(r.teacher);
        if (teacherKey) uniqueTeachers.add(teacherKey);

        if (Array.isArray(r.subjects)) {
          r.subjects.forEach(s => {
            const subjectKey = normalizeTerm(s);
            if (subjectKey) uniqueSubjects.add(subjectKey);
          });
        }

        parseSectionsArray(r.section).forEach(sec => {
          const sectionKey = normalizeTerm(sec);
          if (sectionKey) uniqueSections.add(sectionKey);
        });
      });

      document.getElementById('statTeachers').textContent = uniqueTeachers.size;
      document.getElementById('statSubjects').textContent = uniqueSubjects.size;
      document.getElementById('statSections').textContent = uniqueSections.size;
    }

    // =========================================================================
    // DATA BASE GUIDE HELPERS & DEVELOPER CSV EXPORT
    // =========================================================================
    function copyAppsScriptCode() {
      const codeText = document.getElementById('appsScriptSnippet').innerText;
      navigator.clipboard.writeText(codeText).then(() => {
        const btn = document.getElementById('copyCodeBtn');
        const orig = btn.innerHTML;
        btn.innerHTML = `<span class="text-emerald-700 font-bold">Copied to Clipboard!</span>`;
        setTimeout(() => { btn.innerHTML = orig; }, 2200);
        showToast('Google Apps Script code copied! Paste it into Code.gs.', 'success');
      });
    }

    function exportToCSV() {
      if (!isDeveloperAuthenticated) {
        openDevLoginModal();
        return;
      }
      if (records.length === 0) {
        showToast('No records available to export.', 'error');
        return;
      }
      const headers = ['ID', 'School', 'Grade Level', 'Teacher Name', 'Subjects', 'Section', 'Updated At'];
      const rows = records.map(r => [
        r.id,
        `"${(r.school || 'Main Central High School').replace(/"/g, '""')}"`,
        `"${(r.gradeLevel || 'Grade 7').replace(/"/g, '""')}"`,
        `"${r.teacher.replace(/"/g, '""')}"`,
        `"${r.subjects.join(', ').replace(/"/g, '""')}"`,
        `"${parseSectionsArray(r.section).join(', ').replace(/"/g, '""')}"`,
        `"${(r.updatedAt || '').replace(/"/g, '""')}"`
      ]);
      const csvContent = [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `teachsync_all_records_${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      showToast(`Exported ${records.length} record(s) to CSV successfully.`, 'success');
    }

    // =========================================================================
    // UI STATUS, TOASTS & UTILITIES
    // =========================================================================
    function updateConnectionUI(state, text) {
      const pill = document.getElementById('connectionPill');
      const dot = document.getElementById('statusDot');
      const label = document.getElementById('statusText');
      const devDesc = document.getElementById('devModeDescription');
      label.textContent = text;

      if (state === 'connected') {
        pill.className = 'flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200';
        dot.className = 'w-2 h-2 rounded-full bg-emerald-500';
        if (devDesc) {
          devDesc.textContent = 'Connected to your Data base Web App URL for live Server synchronization.';
        }
      } else if (state === 'syncing') {
        pill.className = 'flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium bg-sky-50 text-sky-800 border border-sky-200';
        dot.className = 'w-2 h-2 rounded-full bg-sky-500 animate-ping';
      } else if (state === 'error') {
        pill.className = 'flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium bg-rose-50 text-rose-800 border border-rose-200';
        dot.className = 'w-2 h-2 rounded-full bg-rose-500';
      } else {
        pill.className = 'flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200';
        dot.className = 'w-2 h-2 rounded-full bg-amber-500 animate-pulse';
        if (devDesc) {
          devDesc.textContent = 'Local Demo Mode is active: Records are stored locally in this browser until you connect a Data base URL.';
        }
      }
    }

    function updateLastSyncTime() {
      const now = new Date();
      document.getElementById('statLastSync').textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }

    function setSubmitLoading(isLoading) {
      const btn = document.getElementById('submitBtn');
      btn.disabled = isLoading;
      btn.style.opacity = isLoading ? '0.7' : '1';
    }

    function showToast(message, type = 'info') {
      const container = document.getElementById('toastContainer');
      const toast = document.createElement('div');

      const colors = {
        success: 'bg-slate-900 text-white border-l-4 border-emerald-400',
        error: 'bg-slate-900 text-white border-l-4 border-rose-500',
        info: 'bg-slate-900 text-white border-l-4 border-indigo-400'
      };

      toast.className = `pointer-events-auto px-4 py-3 rounded-xl shadow-xl text-xs font-medium flex items-center justify-between gap-3 transition-all duration-300 transform translate-y-2 opacity-0 ${colors[type] || colors.info}`;
      toast.innerHTML = `<span>${escapeHtml(message)}</span>`;
      container.appendChild(toast);

      requestAnimationFrame(() => {
        toast.classList.remove('translate-y-2', 'opacity-0');
      });

      setTimeout(() => {
        toast.classList.add('opacity-0', 'translate-y-2');
        setTimeout(() => toast.remove(), 300);
      }, 3600);
    }

    function formatTimestamp(date) {
      return date.toLocaleString([], {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    }

    function formatShortUpdated(value) {
      const raw = String(value || '').trim();
      if (!raw) return 'Today';
      const parsed = new Date(raw);
      if (!isNaN(parsed.getTime())) {
        const now = new Date();
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const targetStart = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
        const diffDays = Math.round((todayStart - targetStart) / 86400000);
        if (diffDays === 0) return 'Today';
        if (diffDays === 1) return 'Yesterday';
        return parsed.toLocaleDateString([], { month: 'short', day: 'numeric' });
      }
      const match = raw.match(/([A-Za-z]{3}\s+\d{1,2}|\d{1,2}\/\d{1,2})/);
      return match ? match[1] : raw.slice(0, 10);
    }

    function getInitials(name) {
      const cleaned = name.replace(/^(Prof\.|Mr\.|Ms\.|Mrs\.|Dr\.)\s*/i, '').trim();
      const parts = cleaned.split(/\s+/);
      if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }

    function escapeHtml(str) {
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }

    function escapeJsString(str) {
      return String(str)
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/"/g, '&quot;');
    }
