/* ========================================================
   서한대출 — main.js
   ======================================================== */
(function () {
  "use strict";

  /* ---------- 유틸 ---------- */
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
  const won = (n) => Math.round(n).toLocaleString("ko-KR") + "원";
  const eok = (n) => {
    const e = Math.floor(n / 1e8);
    const m = Math.round((n % 1e8) / 1e4);
    let s = "";
    if (e > 0) s += e + "억 ";
    if (m > 0) s += m.toLocaleString("ko-KR") + "만";
    return (s.trim() || "0") + "원";
  };

  /* ---------- 헤더 스크롤 효과 ---------- */
  const header = $("#siteHeader");
  const onScroll = () => header.classList.toggle("scrolled", window.scrollY > 40);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  /* ---------- Reveal on scroll ---------- */
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add("in");
          io.unobserve(e.target);
        }
      });
    },
    { threshold: 0.15 }
  );
  $$(".reveal").forEach((el) => io.observe(el));

  /* ---------- 숫자 카운트업 ---------- */
  const countEls = $$("[data-count]");
  const countIO = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        const el = e.target;
        const target = +el.dataset.count;
        const suffix = el.dataset.suffix || "";
        const dur = 1200;
        const start = performance.now();
        const tick = (now) => {
          const p = Math.min((now - start) / dur, 1);
          const eased = 1 - Math.pow(1 - p, 3);
          el.textContent = Math.round(target * eased) + suffix;
          if (p < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        countIO.unobserve(el);
      });
    },
    { threshold: 0.5 }
  );
  countEls.forEach((el) => countIO.observe(el));

  /* ---------- 자금 용도 토글 ---------- */
  let purpose = "buy"; // buy | own
  $$(".purpose-opt").forEach((btn) => {
    btn.addEventListener("click", () => {
      $$(".purpose-opt").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      purpose = btn.dataset.purpose;
      // 이미 조회한 결과가 있으면 LTV/한도 재계산
      if (lastPrice) renderResult(lastSource, lastPrice);
    });
  });

  /* ---------- 시세 조회 시뮬레이션 ----------
     실제 서비스에서는 주소 → 좌표 → KB/부동산테크/공시지가 API 순으로
     호출하게 됩니다. 여기서는 입력 주소를 시드로 한 결정적 모의 데이터를
     사용해 "차례로 검색"되는 흐름을 재현합니다. */
  function hashSeed(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) / 4294967295; // 0~1
  }

  // 주소별로 어떤 소스에서 시세가 잡히는지 결정 (일부 주소는 KB에 없어 다음 소스로 폴백)
  function resolvePrice(addr) {
    const seed = hashSeed(addr.trim());
    // 기준 시세: 2.2억 ~ 12.5억
    const base = 2.2e8 + seed * 10.3e8;
    // 소스 결정: 70% KB, 20% 부동산테크, 10% 공시지가
    let source;
    if (seed < 0.7) source = "kb";
    else if (seed < 0.9) source = "rtech";
    else source = "gongsi";
    // 공시지가는 시세보다 낮게 평가되는 특성 반영
    const price = source === "gongsi" ? base * 0.68 : base;
    return { source, price: Math.round(price / 1e6) * 1e6 };
  }

  const SOURCE_INFO = {
    kb: { label: "KB부동산 최근 시세", icon: "ph-buildings" },
    rtech: { label: "부동산테크 시세", icon: "ph-chart-line-up" },
    gongsi: { label: "공시지가 기준 환산", icon: "ph-file-text" },
  };

  // 자금 용도별 LTV (예시값)
  const LTV = { buy: 0.7, own: 0.6 };

  let lastPrice = 0;
  let lastSource = null;

  const lookupBtn = $("#lookupBtn");
  const addrInput = $("#addrInput");
  const loading = $("#calcLoading");
  const loadingText = $("#loadingText");
  const result = $("#calcResult");

  // 검색 단계 메시지 (KB → 부동산테크 → 공시지가)
  const SEARCH_STEPS = [
    "KB부동산 시세 조회 중…",
    "부동산테크 시세 조회 중…",
    "공시지가 기준 환산 중…",
  ];

  function runLookup() {
    const addr = addrInput.value.trim();
    if (addr.length < 5) {
      addrInput.focus();
      addrInput.closest(".input-wrap").style.borderColor = "#c0492f";
      setTimeout(() => (addrInput.closest(".input-wrap").style.borderColor = ""), 1200);
      return;
    }

    const { source, price } = resolvePrice(addr);
    // 최종 소스까지 몇 단계를 "거쳐" 보여줄지 결정
    const order = ["kb", "rtech", "gongsi"];
    const stopAt = order.indexOf(source);

    result.hidden = true;
    loading.hidden = false;
    lookupBtn.disabled = true;

    let step = 0;
    loadingText.textContent = SEARCH_STEPS[0];

    const interval = setInterval(() => {
      step++;
      if (step > stopAt) {
        clearInterval(interval);
        loading.hidden = true;
        lookupBtn.disabled = false;
        renderResult(source, price);
        return;
      }
      loadingText.textContent = SEARCH_STEPS[step];
    }, 750);
  }

  function renderResult(source, price) {
    lastSource = source;
    lastPrice = price;

    const ltv = LTV[purpose];
    const limit = Math.round((price * ltv) / 1e6) * 1e6;

    $("#resultSource").innerHTML =
      `<i class="ph ${SOURCE_INFO[source].icon}"></i> ${SOURCE_INFO[source].label} 적용` +
      (source !== "kb" ? " (상위 시세 미확인 → 차순위 적용)" : "");

    $("#priceOut").textContent = eok(price);
    $("#ltvOut").textContent = Math.round(ltv * 100) + "%";
    $("#limitOut").textContent = eok(limit);

    result.hidden = false;
    result.scrollIntoView({ behavior: "smooth", block: "center" });

    setupDesired(limit);
  }

  lookupBtn.addEventListener("click", runLookup);
  addrInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") runLookup();
  });

  /* ---------- 희망 대출금액 입력 ---------- */
  const desiredInput = $("#desiredInput");
  const desiredBar = $("#desiredBar");
  const desiredHint = $("#desiredHint");
  const toApplyBtn = $("#toApplyBtn");
  let currentLimit = 0;

  function setupDesired(limit) {
    currentLimit = limit;
    desiredInput.value = "";
    desiredBar.style.width = "0%";
    desiredBar.classList.remove("over");
    desiredHint.classList.remove("over");
    desiredHint.textContent = `예상한도 ${eok(limit)} 이내에서 희망 금액을 입력해보세요.`;
    toApplyBtn.hidden = true;
  }

  desiredInput.addEventListener("input", () => {
    // 숫자만 추출 후 천단위 콤마
    let raw = desiredInput.value.replace(/[^\d]/g, "");
    let val = raw ? parseInt(raw, 10) : 0;
    desiredInput.value = raw ? val.toLocaleString("ko-KR") : "";

    if (!currentLimit) return;
    const ratio = Math.min(val / currentLimit, 1.15);
    desiredBar.style.width = Math.min(ratio * 100, 100) + "%";

    if (val > currentLimit) {
      desiredBar.classList.add("over");
      desiredHint.classList.add("over");
      desiredHint.textContent = `예상한도(${eok(currentLimit)})를 초과했습니다. 한도 내 금액으로 조정해보세요.`;
      toApplyBtn.hidden = true;
    } else if (val > 0) {
      desiredBar.classList.remove("over");
      desiredHint.classList.remove("over");
      const pct = Math.round((val / currentLimit) * 100);
      desiredHint.textContent = `예상한도의 약 ${pct}% (${won(val)}) 신청 예정`;
      toApplyBtn.hidden = false;
    } else {
      toApplyBtn.hidden = true;
      desiredHint.textContent = `예상한도 ${eok(currentLimit)} 이내에서 희망 금액을 입력해보세요.`;
    }
  });

  /* ---------- 연락처 자동 하이픈 ---------- */
  const phoneInput = $("#phoneInput");
  phoneInput.addEventListener("input", () => {
    let v = phoneInput.value.replace(/[^\d]/g, "").slice(0, 11);
    if (v.length > 7) v = v.replace(/(\d{3})(\d{4})(\d{1,4})/, "$1-$2-$3");
    else if (v.length > 3) v = v.replace(/(\d{3})(\d{1,4})/, "$1-$2");
    phoneInput.value = v;
  });

  /* ---------- 상담신청 제출 ---------- */
  const submitBtn = $("#submitBtn");
  const formMsg = $("#formMsg");

  submitBtn.addEventListener("click", () => {
    const name = $("#nameInput").value.trim();
    const phone = phoneInput.value.trim();
    const agree = $("#agreeChk").checked;

    formMsg.hidden = false;

    if (!name || phone.replace(/[^\d]/g, "").length < 10) {
      formMsg.className = "form-msg err";
      formMsg.textContent = "성함과 올바른 연락처를 입력해주세요.";
      return;
    }
    if (!agree) {
      formMsg.className = "form-msg err";
      formMsg.textContent = "개인정보 수집·이용 동의가 필요합니다.";
      return;
    }

    const limitText = lastPrice ? eok(Math.round((lastPrice * LTV[purpose]) / 1e6) * 1e6) : "미조회";
    submitBtn.disabled = true;
    submitBtn.textContent = "접수 중…";

    setTimeout(() => {
      formMsg.className = "form-msg ok";
      formMsg.textContent = `${name}님, 상담 신청이 접수되었습니다. 예상한도(${limitText}) 정보와 함께 곧 연락드리겠습니다.`;
      submitBtn.disabled = false;
      submitBtn.textContent = "상담 신청하기";
    }, 900);
  });
})();
