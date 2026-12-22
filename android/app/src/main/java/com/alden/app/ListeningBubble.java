package com.alden.app;

import android.animation.TimeInterpolator;
import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.util.AttributeSet;
import android.view.View;
import android.view.animation.LinearInterpolator;
import android.view.animation.OvershootInterpolator;

import androidx.core.graphics.PathParser;

/**
 * The round listening bubble: Alden looking over the timeline, with ripples
 * for the voice and a ring that runs down while it is quiet. Only draws and
 * animates; DictationActivity decides what happens.
 *
 * The shapes are those of ALDENS and alEye in src/js/29-story-draw.js. The
 * picture is 92 units wide, from (8, 6); the timeline is at y = 78.
 */
public class ListeningBubble extends View {

    static final int EYES_WIDE = 0;
    static final int EYES_ROUND = 1;
    static final int EYES_HAPPY = 2;

    private static final int INK = 0xFF1D2A28;
    private static final int CREAM = 0xFFFFFAF0;
    private static final String CAT = "M-36,-3C-42,-40 -28,-46 -28,-60V-97L-13,-83H13L28,-97V-60C28,-46 42,-40 36,-3Z";
    private static final String PUPPY = "M-34,-3C-38,-28 -27,-36 -25,-42C-36,-60 -30,-92 0,-92C30,-92 36,-60 25,-42C27,-36 38,-28 34,-3Z";
    private static final String PUPPY_EAR = "M-20,-88C-38,-96 -52,-80 -50,-58C-49,-44 -36,-44 -33,-56L-27,-76Z";
    private static final String PUPPY_FOLD = "M-27,-80C-33,-72 -30,-62 -34,-54";

    private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint line = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path circle = new Path();
    private final Path body = new Path();
    private final Path ears = new Path();
    private final Path folds = new Path();
    private final RectF box = new RectF();

    private int sky = 0xFF8FD8BB;
    private int ground = 0xFF5FBD99;
    private int button = 0xFF4D7C6F;
    private boolean puppy = false;
    private int eyes = EYES_WIDE;

    private float cover = 1f;   // 1 = still the button's colour, 0 = the bubble
    private float rise = 0f;    // 0 = Alden below the line, 1 = up
    private float tilt = 0f;    // 0 = upright, 1 = head tilted
    private float tiltTo = 0f;
    private float voice = 0f;
    private float voiceTo = 0f;
    private float quiet = -1f;  // ring: 0..1 of the silence used up, below 0 = no ring
    private float ring = 0f;    // how visible the ring is
    private float blink = 1f;
    private long born = 0;
    private long tickedAt = 0;

    // Not an animator: those stop when the phone's animations are off, and the
    // ring says how much time is left.
    private final Runnable clock = new Runnable() {
        @Override
        public void run() {
            tick();
            postOnAnimation(this);
        }
    };

    public ListeningBubble(Context context, AttributeSet attrs) {
        super(context, attrs);
        line.setStyle(Paint.Style.STROKE);
        line.setStrokeCap(Paint.Cap.ROUND);
        line.setStrokeJoin(Paint.Join.ROUND);
        setCharacter(false);
    }

    void setCharacter(boolean isPuppy) {
        puppy = isPuppy;
        body.set(PathParser.createPathFromPathData(puppy ? PUPPY : CAT));
        ears.reset();
        folds.reset();
        if (!puppy) return;
        Matrix flip = new Matrix();
        flip.setScale(-1, 1);
        for (String d : new String[] { PUPPY_EAR, PUPPY_FOLD }) {
            Path side = PathParser.createPathFromPathData(d);
            Path other = new Path();
            side.transform(flip, other);
            (d.equals(PUPPY_EAR) ? ears : folds).addPath(side);
            (d.equals(PUPPY_EAR) ? ears : folds).addPath(other);
        }
    }

    void setColors(int skyColor, int groundColor, int buttonColor) {
        sky = skyColor;
        ground = groundColor;
        button = buttonColor;
        invalidate();
    }

    void setEyes(int kind) {
        eyes = kind;
        invalidate();
    }

    /** 0..1, how loud the voice is now. */
    void setVoice(float level) {
        voiceTo = Math.max(0f, Math.min(1f, level));
    }

    /** How much of the allowed silence has passed, 0..1; below 0 hides the ring. */
    void setQuiet(float part) {
        quiet = part;
        tiltTo = part < 0 ? 0f : 1f;
        if (part >= 0) voiceTo = 0f;
    }

    /** Grow out of the button that was pressed. from: its centre and width on screen. */
    void popFrom(float screenX, float screenY, float width) {
        place(screenX, screenY, width);
        animate().translationX(0).translationY(0).scaleX(1).scaleY(1)
                .setInterpolator(new OvershootInterpolator(1.3f)).setDuration(460).start();
        run(0, 180, new LinearInterpolator(), v -> cover = 1f - v);
        run(150, 480, new OvershootInterpolator(1.6f), v -> rise = v);
        born = android.os.SystemClock.uptimeMillis();
        tickedAt = born;
        postOnAnimation(clock);
    }

    /** Shrink back into the button, then run after. */
    void shrinkTo(float screenX, float screenY, float width, Runnable after) {
        float[] to = offset(screenX, screenY);
        voiceTo = 0f;
        quiet = -1f;
        run(60, 160, new LinearInterpolator(), v -> cover = v);
        animate().translationX(to[0]).translationY(to[1]).scaleX(width / getWidth()).scaleY(width / getWidth())
                .setInterpolator(new android.view.animation.AccelerateInterpolator(1.2f)).setDuration(230)
                .withEndAction(after).start();
    }

    private float[] offset(float screenX, float screenY) {
        int[] parent = new int[2];
        ((View) getParent()).getLocationOnScreen(parent); // unlike our own, not moved by the animation
        return new float[] {
                screenX - parent[0] - getLeft() - getWidth() / 2f,
                screenY - parent[1] - getTop() - getHeight() / 2f };
    }

    private void place(float screenX, float screenY, float width) {
        float[] at = offset(screenX, screenY);
        setTranslationX(at[0]);
        setTranslationY(at[1]);
        setScaleX(width / getWidth());
        setScaleY(width / getWidth());
    }

    private interface Step { void at(float v); }

    private void run(long delay, long ms, TimeInterpolator curve, Step step) {
        ValueAnimator a = ValueAnimator.ofFloat(0f, 1f);
        a.setStartDelay(delay);
        a.setDuration(ms);
        a.setInterpolator(curve);
        a.addUpdateListener(x -> {
            step.at((float) x.getAnimatedValue());
            invalidate();
        });
        a.start();
    }

    private void tick() {
        long now = android.os.SystemClock.uptimeMillis();
        float ms = now - tickedAt;
        tickedAt = now;
        voice += (voiceTo - voice) * ease(ms, 60f);
        tilt += (tiltTo - tilt) * ease(ms, 130f);
        ring += ((quiet >= 0 ? 1f : 0f) - ring) * ease(ms, 100f);
        long t = (now - born) % 4200;
        blink = t > 3950 ? Math.max(0.1f, Math.abs(t - 4075) / 125f) : 1f;
        invalidate();
    }

    /** Share of the way to go in this frame, whatever the screen's refresh rate. */
    private static float ease(float ms, float slowness) {
        return 1f - (float) Math.exp(-ms / slowness);
    }

    @Override
    protected void onDetachedFromWindow() {
        removeCallbacks(clock);
        super.onDetachedFromWindow();
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        circle.reset();
        circle.addCircle(w / 2f, h / 2f, w / 2f, Path.Direction.CW);
    }

    @Override
    protected void onDraw(Canvas c) {
        float w = getWidth(), mid = w / 2f, dp = getResources().getDisplayMetrics().density;

        fill.setColor(sky); // ripples, outside the view: its parents do not clip
        fill.setAlpha(56);
        c.drawCircle(mid, mid, mid * (1f + voice * 0.36f), fill);
        fill.setAlpha(102);
        c.drawCircle(mid, mid, mid * (1f + voice * 0.20f), fill);
        fill.setAlpha(255);
        c.drawCircle(mid, mid, mid, fill);

        c.save();
        c.clipPath(circle);
        c.scale(w / 92f, w / 92f);
        c.translate(-8f, -6f);
        fill.setColor(ground);
        c.drawRect(0, 78, 108, 108, fill);
        c.save();
        c.clipRect(-20f, -40f, 128f, 79f); // behind the line
        c.translate(0, (1f - rise) * 70f + tilt * 4f);
        c.rotate(-9f * tilt, 54f, 110f);
        drawAlden(c);
        c.restore();
        stroke(INK, 5f);
        c.drawLine(0, 78, 108, 78, line);
        stroke(INK, 9f);
        float paw = 15f * size();
        c.drawLine(54 - paw, 78, 54 - paw, 82, line);
        c.drawLine(54 + paw, 78, 54 + paw, 82, line);
        c.restore();

        if (cover > 0f) {
            fill.setColor(button);
            fill.setAlpha(Math.round(255 * Math.min(1f, cover)));
            c.drawCircle(mid, mid, mid, fill);
            fill.setAlpha(255);
        }
        if (ring > 0.02f && quiet >= 0f) {
            stroke(CREAM, 4.5f * dp);
            line.setAlpha(Math.round(255 * ring));
            float r = mid + 8f * dp;
            box.set(mid - r, mid - r, mid + r, mid + r);
            c.drawArc(box, -90f, 360f * (1f - Math.min(1f, quiet)), false, line);
            line.setAlpha(255);
        }
    }

    private float size() {
        return puppy ? 0.62f : 0.74f;
    }

    private void drawAlden(Canvas c) {
        float k = size();
        c.translate(54f, 78f + 38f * k);
        c.scale(k, k);
        shape(c, body);
        if (puppy) {
            shape(c, ears);
            stroke(CREAM, 3.4f);
            c.drawPath(folds, line);
        }
        for (int side = -1; side <= 1; side += 2) eye(c, side * 13.5f, -59f);
    }

    private void shape(Canvas c, Path p) {
        fill.setColor(INK);
        c.drawPath(p, fill);
        stroke(INK, 7f);
        c.drawPath(p, line);
    }

    private void eye(Canvas c, float x, float y) {
        float r = 9.4f;
        if (eyes == EYES_HAPPY) {
            float q = r * 0.72f;
            stroke(CREAM, r * 0.36f);
            box.set(x - q, y - q * 0.4f, x + q, y + q * 1.2f);
            c.drawArc(box, 180f, 180f, false, line);
            return;
        }
        boolean wide = eyes == EYES_WIDE;
        c.save();
        c.scale(1f, blink, x, y);
        fill.setColor(CREAM);
        c.drawCircle(x, y, wide ? r * 1.14f : r, fill);
        fill.setColor(INK);
        c.drawCircle(x + 1.3f, y, r * (wide ? 0.34f : 0.74f), fill);
        if (!wide) {
            fill.setColor(CREAM);
            c.drawCircle(x + 1.3f + r * 0.26f, y - r * 0.26f, r * 0.26f, fill);
        }
        c.restore();
    }

    private void stroke(int color, float width) {
        line.setColor(color);
        line.setStrokeWidth(width);
    }
}
