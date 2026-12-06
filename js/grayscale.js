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
