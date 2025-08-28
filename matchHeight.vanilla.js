/*!
 * matchHeight (Vanilla JS)
 * A jQuery-free alternative to jquery.matchHeight
 * Author: yama-dev
 * License: MIT
 */
(function (global, factory) {
  if (typeof module !== "undefined" && typeof module.exports !== "undefined") {
    module.exports = factory();
  } else {
    global.matchHeight = factory();
  }
})(typeof window !== "undefined" ? window : this, function () {
  "use strict";

  // ===== Utilities =====
  const raf = (cb) => (window.requestAnimationFrame ? requestAnimationFrame(cb) : setTimeout(cb, 16));
  const throttle = (fn, wait = 100) => {
    let t = 0, pending = null;
    return function (...args) {
      const now = Date.now();
      if (now - t >= wait) {
        t = now;
        fn.apply(this, args);
      } else {
        clearTimeout(pending);
        pending = setTimeout(() => {
          t = Date.now();
          fn.apply(this, args);
        }, wait - (now - t));
      }
    };
  };

  const isElement = (node) => node && node.nodeType === 1;
  const asArray = (selOrList) => {
    if (!selOrList) return [];
    if (typeof selOrList === "string") return Array.from(document.querySelectorAll(selOrList));
    if (selOrList instanceof NodeList || selOrList instanceof HTMLCollection) return Array.from(selOrList);
    if (Array.isArray(selOrList)) return selOrList.filter(isElement);
    if (isElement(selOrList)) return [selOrList];
    return [];
  };

  // temporarily clear style to measure natural height
  const CLEAR_PROP = Symbol("matchHeight.clearMarker");
  const PROPERTY = "minHeight"; // 互換性のため 'min-height' 相当を使う（レイアウト崩れが少ない）
  const AUTO_STYLE = "";

  function _clearInlineHeight(el) {
    if (!isElement(el)) return;
    if (el[CLEAR_PROP] !== true) {
      el.dataset.prevMinHeight = el.style.minHeight || "";
      el[CLEAR_PROP] = true;
    }
    el.style.minHeight = AUTO_STYLE;
  }

  function _restoreInlineHeight(el) {
    if (!isElement(el)) return;
    if (el[CLEAR_PROP] === true) {
      el.style.minHeight = el.dataset.prevMinHeight || "";
      delete el.dataset.prevMinHeight;
      el[CLEAR_PROP] = false;
    }
  }

  function _naturalOuterHeight(el) {
    // 空要素や非表示は 0 扱い
    if (!isElement(el) || el.getClientRects().length === 0) return 0;
    // display:none の場合は測れないためスキップ（必要ならユーザー側で一時的に表示してください）
    // padding/border 込みの高さがほしいので getBoundingClientRect を使用
    const rect = el.getBoundingClientRect();
    return rect.height;
  }

  function _byRows(elements, tolerance = 1) {
    // 行（top位置）ごとにグルーピング
    const rows = [];
    const tops = [];
    elements.forEach((el) => {
      if (!isElement(el)) return;
      const rect = el.getBoundingClientRect();
      const top = rect.top;
      // 近似（±tolerance）で同一行扱い
      let rowIndex = -1;
      for (let i = 0; i < tops.length; i++) {
        if (Math.abs(tops[i] - top) <= tolerance) {
          rowIndex = i;
          break;
        }
      }
      if (rowIndex === -1) {
        tops.push(top);
        rows.push([el]);
      } else {
        rows[rowIndex].push(el);
      }
    });
    return rows;
  }

  function _setGroupHeight(els, target = null) {
    if (!els || !els.length) return;
    // いったん解除して自然高さを測る
    els.forEach(_clearInlineHeight);

    let max = 0;
    if (target && isElement(target)) {
      max = _naturalOuterHeight(target);
    } else {
      for (const el of els) {
        const h = _naturalOuterHeight(el);
        if (h > max) max = h;
      }
    }

    els.forEach((el) => {
      // 0だと解除扱いに近くなるため、1px未満の場合は何もしない
      if (max > 0) el.style[PROPERTY] = `${max}px`;
      // 測定前の記録は不要になったのでマーカー解除
      el[CLEAR_PROP] = false;
    });
  }

  // ===== Core =====
  const registry = new Set(); // Set<HTMLElement>
  let resizeCleanup = null;
  let ro = null;

  const api = {
    /**
     * 明示的に高さ揃えを実行
     * @param {string|Element|Element[]|NodeList} elements
     * @param {{byRow?: boolean, target?: Element|null, tolerance?: number}} options
     */
    apply(elements, options = {}) {
      const { byRow = true, target = null, tolerance = 1 } = options;
      const list = asArray(elements).filter((el) => el && el.offsetParent !== null); // レイアウト参加要素のみ

      if (!list.length) return;

      if (byRow) {
        const rows = _byRows(list, tolerance);
        rows.forEach((row) => _setGroupHeight(row, target));
      } else {
        _setGroupHeight(list, target);
      }

      // 監視対象に登録
      list.forEach((el) => registry.add(el));
    },

    /**
     * data-mh="groupName" をスキャンしてグループ毎に高さ揃え
     * @param {Element|Document} root
     * @param {{byRow?: boolean, tolerance?: number}} options
     */
    scan(root = document, options = {}) {
      const { byRow = true, tolerance = 1 } = options;
      const all = Array.from(root.querySelectorAll("[data-mh]"));
      if (!all.length) return;

      // グループ名ごとにまとめる
      const groups = new Map(); // name -> Element[]
      for (const el of all) {
        const name = el.getAttribute("data-mh") || "";
        if (!groups.has(name)) groups.set(name, []);
        groups.get(name).push(el);
      }

      // 各グループに適用
      groups.forEach((els) => {
        if (byRow) {
          const rows = _byRows(els, tolerance);
          rows.forEach((row) => _setGroupHeight(row, null));
        } else {
          _setGroupHeight(els, null);
        }
        els.forEach((el) => registry.add(el));
      });
    },

    /**
     * すべて（または指定要素）を再計測して再適用
     * @param {string|Element|Element[]|NodeList} [elements]
     */
    update(elements) {
      const targets = elements ? new Set(asArray(elements)) : registry;
      if (!targets.size) return;

      // 一旦解除してからまとめて再適用
      const arr = Array.from(targets);
      arr.forEach(_clearInlineHeight);

      // data-mh があればグルーピング、無ければ単独で byRow=true として扱う
      const groups = new Map(); // key: groupName|"__noGroup__", value: Element[]
      const NO = "__noGroup__";
      for (const el of arr) {
        const name = el.getAttribute("data-mh");
        const key = name ? name : NO;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(el);
      }

      groups.forEach((els, key) => {
        if (key === NO) {
          const rows = _byRows(els, 1);
          rows.forEach((row) => _setGroupHeight(row, null));
        } else {
          const rows = _byRows(els, 1);
          rows.forEach((row) => _setGroupHeight(row, null));
        }
      });
    },

    /**
     * 指定要素（群）の高さ揃えを解除（inline style を戻す）
     * @param {string|Element|Element[]|NodeList} elements
     */
    destroy(elements) {
      const list = asArray(elements);
      list.forEach((el) => {
        _restoreInlineHeight(el);
        el.style.minHeight = ""; // 念のためクリア
        registry.delete(el);
      });
    },

    /**
     * すべて解除
     */
    destroyAll() {
      Array.from(registry).forEach((el) => {
        _restoreInlineHeight(el);
        el.style.minHeight = "";
      });
      registry.clear();
    },

    /**
     * 監視（リサイズ時に自動 update）。二重登録は無視。
     */
    enableAutoUpdate() {
      if ("ResizeObserver" in window) {
        if (!ro) {
          ro = new ResizeObserver(throttle(() => api.update(), 100));
          ro.observe(document.documentElement);
        }
      } else if (!resizeCleanup) {
        const onResize = throttle(() => api.update(), 100);
        window.addEventListener("resize", onResize, { passive: true });
        resizeCleanup = () => window.removeEventListener("resize", onResize);
      }
    },

    /**
     * 自動更新監視を停止
     */
    disableAutoUpdate() {
      if (ro) {
        ro.disconnect();
        ro = null;
      }
      if (resizeCleanup) {
        resizeCleanup();
        resizeCleanup = null;
      }
    },
  };

  // 初期ロード後の自動スキャン
  raf(() => {
    api.scan(document, { byRow: true });
    api.enableAutoUpdate();
  });

  return api;
});
