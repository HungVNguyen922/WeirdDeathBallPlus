// PHYSICS - ECHO: the special that copies the last special anyone used. Never draws. Tuning: special-constants.js (ECHO_*). Load after paint.js.
//
// HOW IT PLAYS
//   Every time any player's special actually starts, its id is remembered (echoLast; across rounds, cleared with a new match). Press Echo and, if there is one, your Echo slot BECOMES that special
//   right there (p.special / p.special2 is swapped to it for the length of its cooldown, so it plays exactly like the real thing: the same cast, the same icon, the same cooldown the real one
//   would give). When that cooldown is over the slot is Echo again, ready to copy whatever was used last by then. So it steals an opponent's special, and doubles your own other special's up time.
//   - The copy has its OWN cooldown: copying the special in your other slot does not wait on (or spend) that one. Its remaining time is stashed while the copy runs and handed back after.
//   - If the copied special could not start (no direction held for a dash, a mine with no wall in reach...), nothing is spent and the slot is Echo again at once.
//   - Specials that are passive, or are an entire mode, are neither remembered nor copied: Hopper, Reel, Fighter, and Echo itself (ECHO_NO).
// State on the player: echo = { field: 'special' | 'special2', id, stash, seen, t } while a copy is running, else null (saved with the player, so rollbacks keep it).

let echoLast = null; // the last special id any player started (see ECHO_NO for what is not remembered)

mixin(Player, {
    // The Echo key went down: become the last special. Returns its id (the caller then presses it as normal), or null if there is nothing to copy / Echo is busy.
    echoBegin(key) {
        if (this.sim || !this.alive || this.echo || !echoLast || this.cd.echo > 0)
            return null;
        const field = key === 'sp2' ? 'special2' : 'special', id = echoLast;
        this.echo = { field, id, stash: this.cd[id] || 0, seen: false, t: 0, sc: typeof score !== 'undefined' ? score[this.team] : 0 };
        this.cd[id] = 0; // the copy has its own cooldown: the real one (if it is yours) waits in the stash
        this[field] = id;
        return id;
    },
    // Back to being Echo: the slot, and the cooldown the real special had.
    echoEnd() {
        const e = this.echo;
        if (!e)
            return;
        if (this[e.field] === e.id)
            this[e.field] = 'echo';
        this.cd[e.id] = e.stash;
        this.echo = null;
    },
    // While a copy of the special in your OTHER slot runs, both share the id (and so the cd[id] entry): cd[id] is the COPY's cooldown, the real one's waits in echo.stash. Anything the
    // real one does (its key press, its casts finishing) runs through echoSwap, which puts the real cooldown in place for the length of the call: two independent cooldowns.
    echoSwap(id, fn) {
        const e = this.echo;
        if (!e || e.id !== id)
            return fn();
        const copy = this.cd[id];
        this.cd[id] = e.stash;
        try {
            return fn();
        } finally {
            e.stash = this.cd[id];
            this.cd[id] = copy;
        }
    },
    echoKey() { return this.echo && (this.echo.field === 'special' ? 'sp' : 'sp2'); }, // the key that is currently the copy
    cdOf(slot, id) { // the cooldown the cap of slot 0 / 1 should show
        const e = this.echo;
        return e && id === e.id && (e.field === 'special' ? 0 : 1) !== slot ? e.stash : this.cd[id];
    },
    // Every tick (stepCasts): the copy runs out when its cooldown has run its course, or at once if it never started.
    echoStep() {
        const pc = !!this.pcast, sc = !!this.scast; // Portal and Swap are held-key specials run by their own steps (portals.js, swap.js), not by startAbility: notice their cast beginning
        if (pc && !this.pcWas && !this.sim)
            echoNote('portal');
        if (sc && !this.scWas && !this.sim)
            echoNote('swap');
        this.pcWas = pc;
        this.scWas = sc;
        const e = this.echo;
        if (!e)
            return;
        e.t += DT;
        e.stash = Math.max(0, e.stash - DT * STG.cdRate);
        if (this[e.field] !== e.id) { // the slot was changed from outside (a pick screen, a campaign): forget the copy
            this.echo = null;
            return;
        }
        const fx = perkFx(this); // skill tree (Ascent / Ascend): echoCut (the copy's first cooldown is this much shorter), echoRegen (it recovers faster), echoRefund (a point your team scores readies it)
        if (this.cd[e.id] > 0) {
            if (!e.seen && fx.echoCut)
                this.cd[e.id] *= 1 - Math.min(0.95, fx.echoCut);
            e.seen = true;
            if (fx.echoRegen)
                this.cd[e.id] = Math.max(0, this.cd[e.id] - DT * fx.echoRegen);
        }
        if (typeof score !== 'undefined') {
            if (fx.echoRefund && e.sc !== undefined && score[this.team] > e.sc && e.seen)
                this.cd[e.id] = 0;
            e.sc = score[this.team];
        }
        const busy = this.casts.length > 0 || this.hopT > 0 || this.clinging || this.awakeT > 0 || this.thornT > 0 || this.smokeT > 0 || this.smokeET > 0 || pc || sc || this.swapTo >= 0;
        if ((e.seen && this.cd[e.id] <= 0 && !busy) || (!e.seen && e.t > ECHO_GRACE && !busy) || e.t > ECHO_MAX_T || !this.alive)
            this.echoEnd();
    },
});
// Called when a special really starts (stepCasts): remember it for Echo.
function echoNote(id) {
    if (!ECHO_NO.includes(id))
        echoLast = id;
}

