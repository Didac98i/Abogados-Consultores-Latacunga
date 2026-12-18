/* ==========================================================================
   Abogados Consultores — interacción del sitio
   ========================================================================== */
(function () {
  "use strict";

  /* Número de WhatsApp en formato internacional, sin + ni ceros.
     0999 221 182  ->  593999221182 */
  var WA_NUMBER = "593999221182";
  var EMAIL = "abogadosconsultoreslatacunga@gmail.com";

  /* Clave pública de Web3Forms (web3forms.com).
     Pega la clave entre las comillas y el formulario intentará enviar
     una copia al correo además de abrir WhatsApp. */
  var WEB3FORMS_KEY = "";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (selector, root) { return (root || document).querySelector(selector); };
  var $$ = function (selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); };
  var isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && /Macintosh/i.test(navigator.userAgent));

  /* Año del pie de página */
  var year = $("#year");
  if (year) year.textContent = new Date().getFullYear();

  /* -----------------------------------------------------------------------
     WhatsApp: app en el móvil y WhatsApp Web en computador
     ----------------------------------------------------------------------- */
  function openWhatsApp(text) {
    var message = encodeURIComponent(text || "Hola, quisiera una consulta gratuita.");
    if (isMobile) {
      window.location.href = "https://wa.me/" + WA_NUMBER + "?text=" + message;
      return;
    }

    var chat = window.open(
      "https://web.whatsapp.com/send?phone=" + WA_NUMBER + "&text=" + message,
      "_blank",
      "noopener"
    );

    if (!chat) {
      window.location.href = "https://wa.me/" + WA_NUMBER + "?text=" + message;
    }
  }

  $$("[data-wa]").forEach(function (link) {
    link.addEventListener("click", function (event) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      openWhatsApp(link.getAttribute("data-wa"));
    });
  });

  /* -----------------------------------------------------------------------
     Cabecera, progreso de lectura y línea de pasos
     ----------------------------------------------------------------------- */
  var header = $("#siteHeader");
  var progress = $("#scrollProgress");
  var steps = $("#steps");
  var heroMedia = $(".hero-media");
  var ticking = false;

  function updateScrollUI() {
    var scrollY = window.scrollY || window.pageYOffset;
    var maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    var ratio = Math.min(1, Math.max(0, scrollY / maxScroll));

    if (header) header.classList.toggle("is-scrolled", scrollY > 32);
    if (progress) progress.style.transform = "scaleX(" + ratio.toFixed(4) + ")";

    if (heroMedia && !reduceMotion && scrollY < window.innerHeight * 1.2) {
      heroMedia.style.translate = "0 " + Math.min(70, scrollY * 0.12).toFixed(1) + "px";
    }

    if (steps) {
      var rect = steps.getBoundingClientRect();
      var start = window.innerHeight * 0.78;
      var value = (start - rect.top) / Math.max(1, rect.height);
      steps.style.setProperty("--step-progress", Math.min(1, Math.max(0, value)).toFixed(4));
    }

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
    }, { threshold: 0.08, rootMargin: "0px 0px -7% 0px" });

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
    if (typeof menu.showModal === "function") {
      menu.showModal();
    } else {
      menu.setAttribute("open", "");
    }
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

    menu.addEventListener("click", function (event) {
      if (event.target === menu) closeMenu();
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
     Áreas de práctica: acordeón con imagen activa
     ----------------------------------------------------------------------- */
  var areaRoot = $("[data-active-area]");
  if (areaRoot) {
    var areas = $$(".area", areaRoot);
    var areaTriggers = $$(".area-trigger", areaRoot);
    var areaMedia = $$(".area-media", areaRoot);
    var areaCaption = $("#areaCaption");
    var areaTitles = ["Derecho administrativo", "Casos civiles", "Casos penales"];

    function openArea(index, focusTrigger) {
      areas.forEach(function (area, position) {
        var isOpen = position === index;
        area.classList.toggle("is-open", isOpen);

        var trigger = $(".area-trigger", area);
        var panel = $(".area-panel", area);
        if (trigger) trigger.setAttribute("aria-expanded", String(isOpen));
        if (panel) panel.inert = !isOpen;
      });

      areaMedia.forEach(function (media, position) {
        media.classList.toggle("is-active", position === index);
      });

      if (areaCaption && areaTitles[index]) areaCaption.textContent = areaTitles[index];
      areaRoot.setAttribute("data-active-area", String(index));

      if (focusTrigger && areaTriggers[index]) areaTriggers[index].focus();
    }

    areas.forEach(function (area, index) {
      var trigger = $(".area-trigger", area);
      if (trigger) {
        trigger.addEventListener("click", function () { openArea(index); });
      }
    });

    if (areaTriggers.length) {
      areaTriggers.forEach(function (trigger, index) {
        trigger.addEventListener("keydown", function (event) {
          var next = null;
          if (event.key === "ArrowDown") next = (index + 1) % areaTriggers.length;
          if (event.key === "ArrowUp") next = (index - 1 + areaTriggers.length) % areaTriggers.length;
          if (event.key === "Home") next = 0;
          if (event.key === "End") next = areaTriggers.length - 1;
          if (next === null) return;
          event.preventDefault();
          openArea(next, true);
        });
      });
    }

    openArea(0);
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

  $$("[data-topic]").forEach(function (button) {
    button.addEventListener("click", function () {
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
  });

  /* -----------------------------------------------------------------------
     Formulario: validación, WhatsApp y copia por Web3Forms / correo
     ----------------------------------------------------------------------- */
  if (!caseForm) return;

  var fieldName = $("#name");
  var fieldPhone = $("#phone");
  var fieldEmail = $("#email");
  var fieldMessage = $("#message");
  var fieldConsent = $("#consent");
  var botcheck = $("#botcheck");
  var submitButton = $("#submitButton");
  var formStatus = $("#formStatus");

  function clearError(input) {
    if (!input) return;
    var field = input.closest(".field");
    if (field) field.classList.remove("is-invalid");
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
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.email = "Revisa el formato del correo.";
    if (message.length < 15) errors.message = "Cuéntanos brevemente qué pasó (al menos una frase).";
    if (!fieldConsent || !fieldConsent.checked) errors.consent = "Marca la casilla para poder enviar tu caso.";
    if (botcheck && botcheck.checked) errors.botcheck = "No se pudo enviar el formulario.";

    [["name", fieldName], ["phone", fieldPhone], ["email", fieldEmail], ["message", fieldMessage]].forEach(function (pair) {
      var input = pair[1];
      var field = input ? input.closest(".field") : null;
      if (field) field.classList.toggle("is-invalid", Boolean(errors[pair[0]]));
      var error = document.getElementById("error-" + pair[0]);
      if (error) error.textContent = errors[pair[0]] || "";
    });

    if (fieldConsent) {
      var check = fieldConsent.closest(".check-field");
      if (check) check.classList.toggle("is-invalid", Boolean(errors.consent));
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

  function buildMessage(data) {
    return "Hola, soy " + data.name + ". Quisiera una consulta gratuita.\n" +
      "Tipo de caso: " + data.topic + "\n\n" +
      data.message + "\n\n" +
      "Mi contacto: " + data.phone +
      (data.email ? "\nCorreo: " + data.email : "");
  }

  function showStatus(text, isError, mailtoHref) {
    if (!formStatus) return;
    formStatus.textContent = text;
    formStatus.classList.add("is-visible");
    formStatus.classList.toggle("is-error", Boolean(isError));

    if (mailtoHref) {
      formStatus.appendChild(document.createTextNode(" "));
      var link = document.createElement("a");
      link.href = mailtoHref;
      link.textContent = "Enviar copia por correo";
      formStatus.appendChild(link);
      formStatus.appendChild(document.createTextNode("."));
    }
  }

  function hideStatus() {
    if (!formStatus) return;
    formStatus.classList.remove("is-visible", "is-error");
    formStatus.textContent = "";
  }

  function sendToWeb3Forms(data) {
    var payload = {
      access_key: WEB3FORMS_KEY,
      subject: "Nueva consulta gratuita: " + data.topic,
      from_name: "Web Abogados Consultores",
      name: data.name,
      phone: data.phone,
      message: "Tipo de caso: " + data.topic + "\n\n" + data.message,
      botcheck: false
    };
    if (data.email) payload.email = data.email;

    return fetch("https://api.web3forms.com/submit", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload)
    }).then(function (response) {
      return response.json();
    });
  }

  caseForm.addEventListener("submit", function (event) {
    event.preventDefault();
    hideStatus();

    var data = validateForm();
    if (!data.valid) {
      var firstErrorKey = ["name", "phone", "email", "message", "consent"].filter(function (key) {
        return data.errors[key];
      })[0];
      var firstInput = firstErrorKey ? document.getElementById(firstErrorKey) : null;
      if (firstInput) firstInput.focus();
      showStatus("Revisa los campos marcados para poder enviar tu caso.", true);
      return;
    }

    var message = buildMessage(data);
    var mailto = "mailto:" + EMAIL +
      "?subject=" + encodeURIComponent("Consulta gratuita: " + data.topic) +
      "&body=" + encodeURIComponent(message);

    openWhatsApp(message);

    if (!WEB3FORMS_KEY) {
      showStatus("Se abrió WhatsApp con tu caso ya escrito. Solo falta pulsar enviar. Si prefieres, también puedes enviarlo por correo.", false, mailto);
      return;
    }

    if (submitButton) {
      submitButton.disabled = true;
      submitButton.setAttribute("aria-busy", "true");
    }
    showStatus("Se abrió WhatsApp con tu caso. También estamos enviando una copia por correo…", false);

    sendToWeb3Forms(data)
      .then(function (result) {
        if (result && result.success) {
          showStatus("Se abrió WhatsApp con tu caso ya escrito. Tu consulta también nos llegó por correo.", false);
        } else {
          showStatus("Se abrió WhatsApp con tu caso ya escrito, pero no pudimos enviar la copia por correo.", true, mailto);
        }
      })
      .catch(function () {
        showStatus("Se abrió WhatsApp con tu caso ya escrito, pero no pudimos enviar la copia por correo.", true, mailto);
      })
      .then(function () {
        if (submitButton) {
          submitButton.disabled = false;
          submitButton.removeAttribute("aria-busy");
        }
      });
  });
})();
