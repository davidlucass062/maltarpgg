/* Animação Malta RP: brasas dentro da caixa de aviso, brilho e efeitos de hover */
(function () {
  if (typeof window === "undefined" || window.__maltaAnim) return;
  window.__maltaAnim = true;

  // Ajuste aqui
  var QUANTIDADE = 60;          // número máximo de brasas (reduzido conforme o tamanho da caixa)
  var VELOCIDADE = 1;           // 0.5 = lento, 2 = rápido
  var COR = "255, 60, 60";      // cor em RGB
  var SELETOR = ".return-banner";

  function aplicarEstilos() {
    if (document.getElementById("malta-anim-css")) return;
    var css = document.createElement("style");
    css.id = "malta-anim-css";
    css.textContent =
      "button{transition:transform .2s ease,box-shadow .2s ease,filter .2s ease}" +
      "button:hover{transform:translateY(-2px);box-shadow:0 6px 20px rgba(" + COR + ",.35);filter:brightness(1.12)}" +
      "button:active{transform:translateY(0)}" +
      "tbody tr{transition:box-shadow .2s ease}" +
      "tbody tr:hover{box-shadow:inset 3px 0 0 rgb(" + COR + ")}" +
      SELETOR + "{position:relative;overflow:hidden;isolation:isolate;transform:translateZ(0)}" +
      SELETOR + ">*:not(.malta-brasas):not(.malta-brilho){position:relative;z-index:1}" +
      ".malta-brasas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:0}" +
      ".malta-brilho{position:absolute;inset:0;pointer-events:none;z-index:0;" +
      "background:radial-gradient(ellipse at 50% -55%,rgba(" + COR + ",.24),transparent 70%);" +
      "animation:maltaPulso 5s ease-in-out infinite}" +
      "@keyframes maltaPulso{0%,100%{opacity:.45}50%{opacity:1}}" +
      "@media (prefers-reduced-motion:reduce){.malta-brilho{animation:none}button:hover{transform:none}}";
    document.head.appendChild(css);
  }

  function ativarCaixa(caixa) {
    if (caixa.dataset.maltaAnim) return;
    caixa.dataset.maltaAnim = "1";

    var brilho = document.createElement("span");
    brilho.className = "malta-brilho";
    brilho.setAttribute("aria-hidden", "true");
    caixa.insertBefore(brilho, caixa.firstChild);

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    var canvas = document.createElement("canvas");
    canvas.className = "malta-brasas";
    canvas.setAttribute("aria-hidden", "true");
    caixa.insertBefore(canvas, caixa.firstChild);

    var ctx = canvas.getContext("2d");
    var L = 0, A = 0, total = 0;
    var brasas = [];
    var anterior = performance.now();
    var observador = typeof ResizeObserver !== "undefined" ? new ResizeObserver(ajustar) : null;

    function nova(noInicio) {
      return {
        x: Math.random() * L,
        y: noInicio ? Math.random() * A : A + 10,
        raio: Math.random() * 2 + 0.6,
        sobe: Math.random() * 0.6 + 0.2,
        fase: Math.random() * Math.PI * 2,
        alfa: Math.random() * 0.5 + 0.2
      };
    }

    function ajustar() {
      var r = window.devicePixelRatio || 1;
      L = Math.max(1, caixa.clientWidth);
      A = Math.max(1, caixa.clientHeight);
      canvas.width = Math.round(L * r);
      canvas.height = Math.round(A * r);
      ctx.setTransform(r, 0, 0, r, 0, 0);

      total = Math.max(12, Math.min(QUANTIDADE, Math.round((L * A) / 2600)));
      while (brasas.length < total) brasas.push(nova(true));
      if (brasas.length > total) brasas.length = total;
    }

    ajustar();
    window.addEventListener("resize", ajustar);
    if (observador) observador.observe(caixa);

    function quadro(agora) {
      if (!canvas.isConnected) {
        if (observador) observador.disconnect();
        window.removeEventListener("resize", ajustar);
        return;
      }

      var passo = Math.min((agora - anterior) / 16.7, 3) * VELOCIDADE;
      anterior = agora;
      ctx.clearRect(0, 0, L, A);

      for (var i = 0; i < brasas.length; i++) {
        var b = brasas[i];
        b.y -= b.sobe * passo;
        b.fase += 0.02 * passo;
        b.x += Math.sin(b.fase) * 0.3 * passo;
        if (b.y < -10) b = brasas[i] = nova(false);

        var alfa = b.alfa * Math.min(1, b.y / (A * 0.5));
        alfa = Math.max(0, alfa);
        ctx.fillStyle = "rgba(" + COR + "," + alfa * 0.2 + ")";
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.raio * 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(" + COR + "," + alfa + ")";
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.raio, 0, Math.PI * 2);
        ctx.fill();
      }
      requestAnimationFrame(quadro);
    }
    requestAnimationFrame(quadro);
  }

  function varrer() {
    document.querySelectorAll(SELETOR).forEach(ativarCaixa);
  }

  function iniciar() {
    aplicarEstilos();
    varrer();

    // O painel re-renderiza o HTML a cada atualização de dados, então reativamos a caixa quando ela é recriada.
    var pendente = false;
    new MutationObserver(function () {
      if (pendente) return;
      pendente = true;
      requestAnimationFrame(function () {
        pendente = false;
        varrer();
      });
    }).observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === "complete") iniciar();
  else window.addEventListener("load", iniciar);
})();
