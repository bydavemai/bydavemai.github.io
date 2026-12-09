/*!
 * Start Bootstrap - Grayscale Bootstrap Theme (http://startbootstrap.com)
 * Code licensed under the Apache License v2.0.
 * For details, see http://www.apache.org/licenses/LICENSE-2.0.
 */

// Navbar turns solid once the page scrolls past 50px; also checked on load,
// so a page reopened mid-scroll starts in the right state
var navbar = document.querySelector('.navbar-fixed-top');

function updateNavbar() {
    navbar.classList.toggle('top-nav-collapse', window.scrollY > 50);
}

window.addEventListener('scroll', updateNavbar, { passive: true });
updateNavbar();

// Smooth scroll for in-page links (the home page's ○ link)
document.querySelectorAll('a.page-scroll').forEach(function(link) {
    link.addEventListener('click', function(event) {
        var target = document.querySelector(link.getAttribute('href'));
        if (!target) return;
        event.preventDefault();
        window.scrollTo({ top: target.offsetTop, behavior: 'smooth' });
    });
});

// Drop focus after a mouse click so links don't stay highlighted;
// keyboard focus is unaffected and styled with :focus-visible
document.addEventListener('mouseup', function(event) {
    var link = event.target.closest('a');
    if (link) link.blur();
});

// Thoughts easter egg: every Nth click on the nav's "Thoughts" link (N from
// data-every, set in _config.yml) swaps the page for the hidden Thoughts view
// instead of opening Substack. The view has no URL; Back or a refresh leaves it.
(function() {
    var link = document.querySelector('.thoughts-link');
    var template = document.getElementById('thoughts-template');
    var pageMain = document.getElementById('page-main');
    if (!link || !template || !pageMain) return;

    var every = parseInt(link.getAttribute('data-every'), 10) || 42;
    var api = (template.getAttribute('data-api') || '').replace(/\/+$/, '');
    var hadIntro = document.body.classList.contains('has-intro');
    var view = null;
    var savedActive = [];
    var memoryCount = 0;

    // Click count persists per browser; falls back to memory if storage is blocked
    function nextCount() {
        try {
            var n = (parseInt(localStorage.getItem('thoughtsClicks'), 10) || 0) + 1;
            localStorage.setItem('thoughtsClicks', String(n));
            return n;
        } catch (e) {
            return ++memoryCount;
        }
    }

    function showThoughts() {
        if (!view) {
            view = template.content.firstElementChild.cloneNode(true);
            pageMain.after(view);
            setupForm(view);
        }
        pageMain.hidden = true;
        view.hidden = false;
        document.body.classList.remove('has-intro');

        // Move the nav's current-page highlight to "Thoughts"
        savedActive = Array.prototype.slice.call(document.querySelectorAll('.nav-links a.active'));
        savedActive.forEach(function(a) {
            a.classList.remove('active');
            a.removeAttribute('aria-current');
        });
        link.classList.add('active');
        link.setAttribute('aria-current', 'page');

        window.scrollTo(0, 0);
        updateNavbar();
    }

    function hideThoughts() {
        if (!view || view.hidden) return;
        view.hidden = true;
        pageMain.hidden = false;
        if (hadIntro) document.body.classList.add('has-intro');
        link.classList.remove('active');
        link.removeAttribute('aria-current');
        savedActive.forEach(function(a) {
            a.classList.add('active');
            a.setAttribute('aria-current', 'page');
        });
        window.scrollTo(0, 0);
        updateNavbar();
    }

    link.addEventListener('click', function(event) {
        // Modified clicks (new tab/window) always go to Substack
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (nextCount() % every !== 0) return;
        event.preventDefault();
        history.pushState({ thoughts: true }, '');
        showThoughts();
    });

    window.addEventListener('popstate', function(event) {
        if (event.state && event.state.thoughts) showThoughts();
        else hideThoughts();
    });

    // Backdoor: 3 clicks within 2 seconds on the lens blemish in the home photo
    // (a faint dark circle just below the water line, right of center) also opens
    // the view. Coordinates are in pixels of img/garibaldi-bg-lake-only.JPG; the
    // photo is drawn with background-size: cover, anchored bottom center.
    // The hit area is exactly the blemish at every size; zooming in enlarges both.
    var BLEMISH = { x: 3283, y: 2822, r: 56, imageWidth: 6000, imageHeight: 4000 };
    var intro = document.querySelector('header.intro');
    var blemishClicks = [];

    if (intro) {
        intro.addEventListener('click', function(event) {
            var rect = intro.getBoundingClientRect();
            var scale = Math.max(rect.width / BLEMISH.imageWidth, rect.height / BLEMISH.imageHeight);
            var imageLeft = (rect.width - BLEMISH.imageWidth * scale) / 2;
            var imageTop = rect.height - BLEMISH.imageHeight * scale;
            var dx = event.clientX - rect.left - (imageLeft + BLEMISH.x * scale);
            var dy = event.clientY - rect.top - (imageTop + BLEMISH.y * scale);
            var radius = BLEMISH.r * scale;

            if (dx * dx + dy * dy > radius * radius) {
                blemishClicks = [];
                return;
            }
            var now = Date.now();
            blemishClicks = blemishClicks.filter(function(t) { return now - t < 2000; });
            blemishClicks.push(now);
            if (blemishClicks.length >= 3) {
                blemishClicks = [];
                history.pushState({ thoughts: true }, '');
                showThoughts();
            }
        });
    }

    // Tidy a visitor's hot take: collapse whitespace, fix "i", calm ALL CAPS and
    // repeated punctuation, capitalize each sentence, and end with punctuation
    function normalizeTake(text) {
        var s = text.replace(/\s+/g, ' ').trim();
        if (!s) return '';
        var letters = s.replace(/[^A-Za-z]/g, '');
        if (letters.length >= 6 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.7) {
            s = s.toLowerCase();
        }
        s = s.replace(/([!?.,])\1+/g, '$1');
        s = s.replace(/\s+([.,!?;:])/g, '$1');
        s = s.replace(/\bi\b/g, 'I');
        s = s.replace(/(^|[.!?]\s+)([a-z])/g, function(m, before, c) { return before + c.toUpperCase(); });
        if (!/[.!?]["')\]]?$/.test(s)) s += '.';
        return s.slice(0, 280);
    }

    // Visitor takes end with a gray attribution, e.g. "— someone in Seattle, United States"
    function addTake(list, text, from) {
        var item = document.createElement('li');
        item.textContent = text;
        if (from) {
            var attribution = document.createElement('span');
            attribution.className = 'take-from';
            attribution.textContent = ' \u2014 ' + from;
            item.appendChild(attribution);
        }
        list.appendChild(item);
    }

    function setupForm(root) {
        var list = root.querySelector('.thoughts-left-list');
        var form = root.querySelector('.thoughts-form');
        var input = form.querySelector('textarea');
        var button = form.querySelector('button');
        var status = form.querySelector('.thoughts-form-status');

        if (api) {
            fetch(api + '/takes')
                .then(function(r) { return r.ok ? r.json() : []; })
                .then(function(takes) { takes.forEach(function(t) { addTake(list, t.text, t.from); }); })
                .catch(function() {});
        }

        form.addEventListener('submit', function(event) {
            event.preventDefault();
            var take = normalizeTake(input.value);
            if (!take) { status.textContent = 'Write a hot take first.'; return; }
            if (!api) { status.textContent = 'Submissions aren\'t open yet.'; return; }
            button.disabled = true;
            status.textContent = 'Sending…';
            fetch(api + '/takes', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: take })
            }).then(function(r) {
                return r.json().catch(function() { return {}; }).then(function(body) { return { ok: r.ok, body: body }; });
            }).then(function(res) {
                if (!res.ok) throw new Error(res.body.error || 'failed');
                input.value = '';
                if (res.body.pending) {
                    status.textContent = 'Thanks! It will show up here once approved.';
                } else {
                    addTake(list, res.body.text || take);
                    status.textContent = 'Thanks!';
                }
            }).catch(function() {
                status.textContent = 'Couldn\'t send that. Try again later.';
            }).then(function() {
                button.disabled = false;
            });
        });
    }
})();

// typewriting script
var TxtType = function(el, toRotate, period) {
    this.toRotate = toRotate;
    this.el = el;
    this.loopNum = 0;
    this.period = parseInt(period, 10) || 2000;
    this.txt = '';
    this.tick();
    this.isDeleting = false;
};

TxtType.prototype.tick = function() {
    var i = this.loopNum % this.toRotate.length;
    var fullTxt = this.toRotate[i];

    if (this.isDeleting) {
    this.txt = fullTxt.substring(0, this.txt.length - 1);
    } else {
    this.txt = fullTxt.substring(0, this.txt.length + 1);
    }

    this.el.innerHTML = '<span class="wrap">'+this.txt+'</span>';

    var that = this;
    var delta = 200 - Math.random() * 100;

    if (this.isDeleting) { delta /= 2; }

    if (!this.isDeleting && this.txt === fullTxt) {
    delta = this.period;
    this.isDeleting = true;
    } else if (this.isDeleting && this.txt === '') {
    this.isDeleting = false;
    this.loopNum++;
    delta = 500;
    }

    setTimeout(function() {
    that.tick();
    }, delta);
};

window.onload = function() {
    var elements = document.getElementsByClassName('typewrite');
    for (var i=0; i<elements.length; i++) {
        var toRotate = elements[i].getAttribute('data-type');
        var period = elements[i].getAttribute('data-period');
        if (toRotate) {
          new TxtType(elements[i], JSON.parse(toRotate), period);
        }
    }
    // INJECT CSS
    var css = document.createElement("style");
    css.type = "text/css";
    css.innerHTML = ".typewrite > .wrap { border-right: 0.05em solid #fff}";
    document.body.appendChild(css);
};
