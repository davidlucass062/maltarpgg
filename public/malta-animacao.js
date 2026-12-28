/* Animação Malta RP: brasas, brilho no topo e efeitos de hover */
(function () {
  if (typeof window === "undefined" || window.__maltaAnim) return;
  window.__maltaAnim = true;

  // Ajuste aqui
  var QUANTIDADE = 60;          // número de brasas
  var VELOCIDADE = 1;           // 0.5 = lento, 2 = rápido
  var COR = "255, 60, 60";      // cor em RGB

  function iniciar() {
    var reduzir = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    var css = document.createElement("style");
    css.textContent =
      "button{transition:transform .2s ease,box-shadow .2s ease,filter .2s ease}" +
      "button:hover{transform:translateY(-2px);box-shadow:0 6px 20px rgba(" + COR + ",.35);filter:brightness(1.12)}" +
      "button:active{transform:translateY(0)}" +
      "tbody tr{transition:box-shadow .2s ease}" +
      "tbody tr:hover{box-shadow:inset 3px 0 0 rgb(" + COR + ")}" +
      "#malta-brilho{position:fixed;top:-250px;left:50%;width:900px;height:500px;margin-left:-450px;" +
      "pointer-events:none;z-index:9998;background:radial-gradient(ellipse,rgba(" + COR + ",.16),transparent 70%);" +
      "animation:maltaPulso 5s ease-in-out infinite}" +
      "#malta-brasas{position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:9999}" +
      "@keyframes maltaPulso{0%,100%{opacity:.4}50%{opacity:1}}" +
      "@media (prefers-reduced-motion:reduce){#malta-brilho{animation:none}button:hover{transform:none}}";
    document.head.appendChild(css);

    var brilho = document.createElement("div");
    brilho.id = "malta-brilho";
    document.body.appendChild(brilho);

    if (reduzir) return;

    var canvas = document.createElement("canvas");
    canvas.id = "malta-brasas";
    canvas.setAttribute("aria-hidden", "true");
    document.body.appendChild(canvas);
    var ctx = canvas.getContext("2d");
    var L = 0, A = 0;

    function ajustar() {
      var r = window.devicePixelRatio || 1;
      L = window.innerWidth;
      A = window.innerHeight;
      canvas.width = L * r;
      canvas.height = A * r;
      ctx.setTransform(r, 0, 0, r, 0, 0);
    }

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

    ajustar();
    window.addEventListener("resize", ajustar);

    var total = L < 700 ? Math.round(QUANTIDADE / 2) : QUANTIDADE;
    var brasas = [];
    for (var i = 0; i < total; i++) brasas.push(nova(true));

    var anterior = performance.now();
    function quadro(agora) {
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

  if (document.readyState === "complete") iniciar();
  else window.addEventListener("load", iniciar);
})();
