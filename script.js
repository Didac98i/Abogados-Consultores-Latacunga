/* ==========================================================================
   Abogados Consultores — interacción del sitio
   ========================================================================== */
(function () {
  "use strict";

  /* Número de WhatsApp en formato internacional, sin + ni ceros.
     0999 221 182  ->  593999221182 */
  var WA_NUMBER = "593999221182";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (selector, root) { return (root || document).querySelector(selector); };
  var $$ = function (selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); };
  var isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && /Macintosh/i.test(navigator.userAgent));
  var pad = function (n) { return (n < 10 ? "0" : "") + n; };

  /* Entrada de la portada */
  function markLoaded() {
    window.requestAnimationFrame(function () {
      document.documentElement.classList.add("is-loaded");
    });
  }
  if (document.readyState === "complete") markLoaded();
  else window.addEventListener("load", markLoaded);
  window.setTimeout(markLoaded, 1800);

  /* Año del pie de página */
  var year = $("#year");
  if (year) year.textContent = new Date().getFullYear();

  /* -----------------------------------------------------------------------
     WhatsApp: app en el móvil y WhatsApp Web en computador.
     ----------------------------------------------------------------------- */
  function whatsappUrl(text) {
    var message = encodeURIComponent(text || "Hola, quisiera una consulta gratuita.");
    if (isMobile) {
      return "https://wa.me/" + WA_NUMBER + "?text=" + message;
    }
    return "https://web.whatsapp.com/send?phone=" + WA_NUMBER + "&text=" + message;
  }

  $$("[data-wa]").forEach(function (link) {
    link.href = whatsappUrl(link.getAttribute("data-wa"));
  });

  /* -----------------------------------------------------------------------
     Scroll: cabecera, progreso, sección actual y botón flotante
     ----------------------------------------------------------------------- */
  var header = $("#siteHeader");
  var progress = $("#scrollProgress");
  var waFloat = $(".wa-float");
  var navLinks = $$(".header-nav a");
  var navTargets = navLinks.map(function (link) {
    return document.getElementById(link.getAttribute("href").slice(1));
  });
  var ticking = false;

  function updateScrollUI() {
    var scrollY = window.scrollY || window.pageYOffset;
    var viewH = window.innerHeight;
    var maxScroll = Math.max(1, document.documentElement.scrollHeight - viewH);
    var ratio = Math.min(1, Math.max(0, scrollY / maxScroll));

    if (header) header.classList.toggle("is-scrolled", scrollY > 24);
    if (progress) progress.style.transform = "scaleX(" + ratio.toFixed(4) + ")";
    if (waFloat) waFloat.classList.toggle("is-visible", scrollY > viewH * 0.6);

    var current = -1;
    navTargets.forEach(function (target, index) {
      if (target && target.getBoundingClientRect().top < viewH * 0.4) current = index;
    });
    navLinks.forEach(function (link, index) {
      link.classList.toggle("is-current", index === current);
    });

    ticking = false;
  }

  function requestScrollUI() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(updateScrollUI);
  }

  window.addEventListener("scroll", requestScrollUI, { passive: true });
  window.addEventListener("resize", requestScrollUI);
  updateScrollUI();

  /* -----------------------------------------------------------------------
     Aparición progresiva de bloques
     ----------------------------------------------------------------------- */
  var revealItems = $$(".reveal");
  if ("IntersectionObserver" in window && !reduceMotion) {
    document.documentElement.classList.add("reveal-enabled");

    var revealObserver = new IntersectionObserver(function (entries, observer) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.08, rootMargin: "0px 0px -6% 0px" });

    revealItems.forEach(function (item) { revealObserver.observe(item); });
  }

  /* -----------------------------------------------------------------------
     Menú a pantalla completa
     ----------------------------------------------------------------------- */
  var menu = $("#menu");
  var menuButton = $("#menuButton");
  var menuClose = $("#menuClose");

  function openMenu() {
    if (!menu || menu.open) return;
    if (typeof menu.showModal === "function") menu.showModal();
    else menu.setAttribute("open", "");
    document.body.classList.add("menu-open");
    if (menuButton) menuButton.setAttribute("aria-expanded", "true");
    if (menuClose) menuClose.focus();
  }

  function closeMenu() {
    if (!menu || !menu.open) return;
    menu.close();
  }

  if (menu && menuButton) {
    menuButton.addEventListener("click", openMenu);
    if (menuClose) menuClose.addEventListener("click", closeMenu);

    menu.addEventListener("close", function () {
      document.body.classList.remove("menu-open");
      menuButton.setAttribute("aria-expanded", "false");
      menuButton.focus();
    });

    $$("[data-menu-link]", menu).forEach(function (link) {
      link.addEventListener("click", function (event) {
        var href = link.getAttribute("href");
        if (!href || href.charAt(0) !== "#") return;
        var target = document.getElementById(href.slice(1));
        if (!target) return;

        event.preventDefault();
        closeMenu();

        window.setTimeout(function () {
          target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
          if (history.replaceState) history.replaceState(null, "", href);
        }, 60);
      });
    });
  }

  /* -----------------------------------------------------------------------
     Áreas de práctica: carrusel con flechas, puntos, teclado y arrastre
     ----------------------------------------------------------------------- */
  var carousel = $("#carousel");
  if (carousel) {
    var track = $("#carouselTrack");
    var slides = $$(".slide", track);
    var dots = $$("#carouselDots button");
    var prevBtn = $("#slidePrev");
    var nextBtn = $("#slideNext");
    var currentLabel = $("#slideCurrent");
    var totalLabel = $("#slideTotal");
    var slideIndex = 0;

    if (totalLabel) totalLabel.textContent = pad(slides.length);

    function slideOffset(index) {
      var gap = parseFloat(window.getComputedStyle(track).columnGap) || 0;
      return index * (carousel.clientWidth + gap);
    }

    function goTo(index) {
      slideIndex = Math.max(0, Math.min(slides.length - 1, index));
      track.style.transform = "translate3d(" + (-slideOffset(slideIndex)) + "px, 0, 0)";

      slides.forEach(function (slide, position) {
        var active = position === slideIndex;
        slide.classList.toggle("is-active", active);
        slide.setAttribute("aria-hidden", String(!active));
        slide.inert = !active;
      });
      dots.forEach(function (dot, position) {
        dot.setAttribute("aria-current", String(position === slideIndex));
      });
      if (currentLabel) currentLabel.textContent = pad(slideIndex + 1);
      if (prevBtn) prevBtn.disabled = slideIndex === 0;
      if (nextBtn) nextBtn.disabled = slideIndex === slides.length - 1;
    }

    if (prevBtn) prevBtn.addEventListener("click", function () { goTo(slideIndex - 1); });
    if (nextBtn) nextBtn.addEventListener("click", function () { goTo(slideIndex + 1); });
    dots.forEach(function (dot, position) {
      dot.addEventListener("click", function () { goTo(position); });
    });

    carousel.setAttribute("tabindex", "0");
    carousel.addEventListener("keydown", function (event) {
      if (event.target !== carousel) return;
      if (event.key === "ArrowRight") { event.preventDefault(); goTo(slideIndex + 1); }
      if (event.key === "ArrowLeft") { event.preventDefault(); goTo(slideIndex - 1); }
    });

    /* Arrastre con ratón o dedo */
    var dragStartX = 0;
    var dragStartY = 0;
    var dragDelta = 0;
    var dragging = false;
    var dragLocked = false;

    carousel.addEventListener("pointerdown", function (event) {
      if (event.button !== 0 || event.target.closest("button, a")) return;
      dragging = true;
      dragLocked = false;
      dragStartX = event.clientX;
      dragStartY = event.clientY;
      dragDelta = 0;
    });

    window.addEventListener("pointermove", function (event) {
      if (!dragging) return;
      var dx = event.clientX - dragStartX;
      var dy = event.clientY - dragStartY;
      if (!dragLocked) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        if (Math.abs(dy) > Math.abs(dx)) { dragging = false; return; }
        dragLocked = true;
        carousel.classList.add("is-dragging");
      }
      dragDelta = dx;
      var edge = (slideIndex === 0 && dx > 0) || (slideIndex === slides.length - 1 && dx < 0);
      var offset = -slideOffset(slideIndex) + (edge ? dx * 0.3 : dx);
      track.style.transform = "translate3d(" + offset + "px, 0, 0)";
    });

    function endDrag() {
      if (!dragging) return;
      dragging = false;
      carousel.classList.remove("is-dragging");
      if (!dragLocked) return;
      var threshold = Math.min(120, carousel.clientWidth * 0.15);
      if (dragDelta < -threshold) goTo(slideIndex + 1);
      else if (dragDelta > threshold) goTo(slideIndex - 1);
      else goTo(slideIndex);
    }

    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
    window.addEventListener("resize", function () { goTo(slideIndex); });

    goTo(0);
  }

  /* -----------------------------------------------------------------------
     Cómo trabajamos: paneles que se expanden. Avanzan solos mientras la
     sección está a la vista, hasta que la persona elige uno.
     ----------------------------------------------------------------------- */
  var panelsRoot = $("#panels");
  if (panelsRoot) {
    var panels = $$(".panel", panelsRoot);
    var panelIndex = 0;
    var panelTimer = null;
    var panelsUserChose = false;

    function openPanel(index) {
      panelIndex = index;
      panels.forEach(function (panel, position) {
        var active = position === index;
        panel.classList.toggle("is-active", active);
        var trigger = $(".panel-trigger", panel);
        if (trigger) trigger.setAttribute("aria-expanded", String(active));
      });
    }

    function stopAuto() {
      if (panelTimer) window.clearInterval(panelTimer);
      panelTimer = null;
    }

    function startAuto() {
      if (reduceMotion || panelsUserChose || panelTimer) return;
      panelTimer = window.setInterval(function () {
        openPanel((panelIndex + 1) % panels.length);
      }, 4200);
    }

    /* El avance automático se detiene en cuanto la persona entra con el
       teclado o el puntero, para que nada se mueva mientras lee. */
    function userTookOver() {
      panelsUserChose = true;
      stopAuto();
    }
    panelsRoot.addEventListener("focusin", userTookOver);
    panelsRoot.addEventListener("pointerdown", userTookOver);

    panels.forEach(function (panel, index) {
      var trigger = $(".panel-trigger", panel);
      if (!trigger) return;
      trigger.addEventListener("click", function () {
        userTookOver();
        openPanel(index);
      });
      panel.addEventListener("mouseenter", function () {
        if (!window.matchMedia("(hover: hover) and (min-width: 821px)").matches) return;
        panelsUserChose = true;
        stopAuto();
        openPanel(index);
      });
    });

    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) startAuto();
          else stopAuto();
        });
      }, { threshold: 0.45 }).observe(panelsRoot);
    }
  }

  /* -----------------------------------------------------------------------
     Botones de temas: preseleccionan el formulario y llevan al contacto
     ----------------------------------------------------------------------- */
  var caseForm = $("#caseForm");
  var topicSelect = $("#topic");

  function setTopic(value) {
    if (!topicSelect) return;
    var found = Array.prototype.find.call(topicSelect.options, function (option) {
      return option.value === value || option.textContent.trim() === value;
    });
    topicSelect.value = found ? found.value : "Otro o no estoy seguro";
  }

  document.addEventListener("click", function (event) {
    var button = event.target.closest("[data-topic]");
    if (!button) return;
    setTopic(button.getAttribute("data-topic") || "");
    var contact = $("#contacto");
    if (contact) contact.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });

    window.setTimeout(function () {
      if (window.matchMedia("(min-width: 900px)").matches) {
        var name = $("#name");
        if (name) name.focus({ preventScroll: true });
      }
    }, reduceMotion ? 20 : 750);
  });

  /* -----------------------------------------------------------------------
     Formulario: validación y envío directo por Gmail (POST /api/contact)
     ----------------------------------------------------------------------- */
  if (!caseForm) return;

  var fieldName = $("#name");
  var fieldPhone = $("#phone");
  var fieldEmail = $("#email");
  var fieldMessage = $("#message");
  var fieldConsent = $("#consent");
  var botcheck = $("#botcheck");
  var submitButton = $("#submitButton");
  var submitLabel = submitButton ? $("span", submitButton) : null;
  var formStatus = $("#formStatus");
  var sending = false;

  function clearError(input) {
    if (!input) return;
    var field = input.closest(".field");
    if (field) field.classList.remove("is-invalid");
    input.removeAttribute("aria-invalid");
    if (input === fieldConsent) input.closest(".check-field").classList.remove("is-invalid");
    var error = document.getElementById("error-" + input.id);
    if (error) error.textContent = "";
  }

  [fieldName, fieldPhone, fieldEmail, fieldMessage, fieldConsent].forEach(function (input) {
    if (!input) return;
    input.addEventListener("input", function () { clearError(input); });
    input.addEventListener("change", function () { clearError(input); });
  });

  function validateForm() {
    var errors = {};
    var name = fieldName ? fieldName.value.trim() : "";
    var phone = fieldPhone ? fieldPhone.value.trim() : "";
    var email = fieldEmail ? fieldEmail.value.trim() : "";
    var message = fieldMessage ? fieldMessage.value.trim() : "";

    if (name.length < 3) errors.name = "Escribe tu nombre completo.";
    if (phone.replace(/\D/g, "").length < 7) errors.phone = "Escribe un número donde podamos contactarte.";
    if (email && !/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) errors.email = "Revisa el formato del correo.";
    if (message.length < 15) errors.message = "Cuéntanos brevemente qué pasó (al menos una frase).";
    if (!fieldConsent || !fieldConsent.checked) errors.consent = "Marca la casilla para poder enviar tu caso.";
    if (botcheck && botcheck.checked) errors.botcheck = "No se pudo enviar el formulario.";

    [["name", fieldName], ["phone", fieldPhone], ["email", fieldEmail], ["message", fieldMessage]].forEach(function (pair) {
      var input = pair[1];
      var field = input ? input.closest(".field") : null;
      if (field) field.classList.toggle("is-invalid", Boolean(errors[pair[0]]));
      if (input) {
        if (errors[pair[0]]) input.setAttribute("aria-invalid", "true");
        else input.removeAttribute("aria-invalid");
      }
      var error = document.getElementById("error-" + pair[0]);
      if (error) error.textContent = errors[pair[0]] || "";
    });

    if (fieldConsent) {
      var check = fieldConsent.closest(".check-field");
      if (check) check.classList.toggle("is-invalid", Boolean(errors.consent));
      if (errors.consent) fieldConsent.setAttribute("aria-invalid", "true");
      else fieldConsent.removeAttribute("aria-invalid");
      var consentError = document.getElementById("error-consent");
      if (consentError) consentError.textContent = errors.consent || "";
    }

    return {
      valid: Object.keys(errors).length === 0,
      errors: errors,
      name: name,
      phone: phone,
      email: email,
      message: message,
      topic: topicSelect ? topicSelect.value : "Consulta general"
    };
  }

  function showStatus(text, state) {
    if (!formStatus) return;
    formStatus.textContent = text;
    formStatus.classList.add("is-visible");
    formStatus.classList.toggle("is-error", state === "error");
    formStatus.classList.toggle("is-success", state === "success");
  }

  function hideStatus() {
    if (!formStatus) return;
    formStatus.classList.remove("is-visible", "is-error", "is-success");
    formStatus.textContent = "";
  }

  caseForm.addEventListener("submit", function (event) {
    event.preventDefault();
    if (sending) return;
    hideStatus();

    var data = validateForm();
    if (!data.valid) {
      var firstErrorKey = ["name", "phone", "email", "message", "consent"].filter(function (key) {
        return data.errors[key];
      })[0];
      var firstInput = firstErrorKey ? document.getElementById(firstErrorKey) : null;
      if (firstInput) firstInput.focus();
      showStatus("Revisa los campos marcados para poder enviar tu caso.", "error");
      return;
    }

    sending = true;
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.setAttribute("aria-busy", "true");
    }
    if (submitLabel) submitLabel.textContent = "Enviando…";
    showStatus("Enviando tu consulta…", "pending");

    fetch("/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        name: data.name,
        phone: data.phone,
        email: data.email,
        topic: data.topic,
        message: data.message,
        consent: true,
        botcheck: botcheck ? botcheck.checked : false
      })
    })
      .then(function (response) {
        return response.json().catch(function () { return {}; }).then(function (result) {
          return { ok: response.ok, result: result };
        });
      })
      .then(function (outcome) {
        if (outcome.ok && outcome.result && outcome.result.success) {
          caseForm.reset();
          [fieldName, fieldPhone, fieldEmail, fieldMessage, fieldConsent].forEach(clearError);
          showStatus(
            outcome.result.message || "Tu consulta se ha enviado exitosamente. Te responderemos pronto.",
            "success"
          );
          return;
        }
        showStatus(
          (outcome.result && outcome.result.message) || "No se pudo enviar tu consulta. Inténtalo de nuevo en unos minutos.",
          "error"
        );
      })
      .catch(function () {
        showStatus("No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.", "error");
      })
      .then(function () {
        sending = false;
        if (submitButton) {
          submitButton.disabled = false;
          submitButton.removeAttribute("aria-busy");
        }
        if (submitLabel) submitLabel.textContent = "Enviar mi caso";
      });
  });
})();
