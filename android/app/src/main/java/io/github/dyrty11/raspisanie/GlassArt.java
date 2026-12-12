package io.github.dyrty11.raspisanie;

import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.LayerDrawable;

/**
 * «Жидкое стекло» без системного размытия: в виджетах и на экране приложения его нельзя
 * включить, поэтому стекло рисуется: цветные пятна света, блик сверху и переливающаяся кромка.
 */
final class GlassArt {
    private GlassArt() {}

    static boolean dark(Context context) {
        return (context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    private static void orb(Canvas canvas, Paint paint, float x, float y, float radius, int color) {
        paint.setShader(new RadialGradient(x, y, radius, color, color & 0x00FFFFFF, Shader.TileMode.CLAMP));
        canvas.drawCircle(x, y, radius, paint);
        paint.setShader(null);
    }

    /** Картинка подложки виджета: ширина и высота в пикселях. Размер ограничен, иначе система не примет. */
    static Bitmap panel(Context context, int width, int height, float radiusDp) {
        float density = context.getResources().getDisplayMetrics().density;
        float shrink = (float) Math.min(1.0, Math.sqrt(300000.0 / ((double) width * height)));
        int w = Math.max(64, Math.round(width * shrink));
        int h = Math.max(64, Math.round(height * shrink));
        float unit = density * shrink;
        float r = radiusDp * unit;
        boolean dark = dark(context);

        Bitmap bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        Path clip = new Path();
        clip.addRoundRect(new RectF(0, 0, w, h), r, r, Path.Direction.CW);
        canvas.clipPath(clip);

        paint.setShader(new LinearGradient(0, 0, w, h,
                dark ? 0xD02B1F5E : 0xD0D6E0FF, dark ? 0xD00F2F4A : 0xD0DDF4F2, Shader.TileMode.CLAMP));
        canvas.drawRect(0, 0, w, h, paint);
        paint.setShader(null);

        float big = Math.max(w, h);
        int a = dark ? 0xFF : 0xAA;
        orb(canvas, paint, w * 0.12f, h * 0.05f, big * 0.75f, (dark ? 0x99 : 0x66) << 24 | 0x8B5CF6);
        orb(canvas, paint, w * 0.95f, h * 0.98f, big * 0.7f, (dark ? 0x88 : 0x66) << 24 | 0x22D3EE);
        orb(canvas, paint, w * 0.05f, h * 0.85f, big * 0.4f, (dark ? 0x66 : 0x55) << 24 | 0xF472B6);
        orb(canvas, paint, w * 0.7f, h * 0.15f, big * 0.3f, (dark ? 0x44 : 0x40) << 24 | 0xFBBF24);

        // блик сверху
        paint.setShader(new LinearGradient(0, 0, 0, h * 0.5f, dark ? 0x3DFFFFFF : 0x70FFFFFF, 0x00FFFFFF, Shader.TileMode.CLAMP));
        canvas.drawRect(0, 0, w, h * 0.5f, paint);
        paint.setShader(null);

        // кромка: яркая в левом верхнем и правом нижнем углах, посередине почти прозрачная
        paint.setStyle(Paint.Style.STROKE);
        float rim = 1.5f * unit;
        RectF edge = new RectF(rim / 2, rim / 2, w - rim / 2, h - rim / 2);
        paint.setStrokeWidth(rim);
        paint.setShader(new LinearGradient(0, 0, w, h, new int[]{0xE6FFFFFF, 0x1AFFFFFF, 0x00FFFFFF, 0x99FFFFFF},
                new float[]{0f, 0.35f, 0.65f, 1f}, Shader.TileMode.CLAMP));
        canvas.drawRoundRect(edge, r - rim / 2, r - rim / 2, paint);

        // тонкая цветная линия внутри кромки: холодная сверху, тёплая снизу (как преломление на краю стекла)
        float inner = 3f * unit;
        RectF edge2 = new RectF(inner, inner, w - inner, h - inner);
        paint.setStrokeWidth(1f * unit);
        paint.setShader(new LinearGradient(0, 0, w, h, new int[]{0x6622D3EE, 0x0022D3EE, 0x00F472B6, 0x66F472B6},
                new float[]{0f, 0.3f, 0.7f, 1f}, Shader.TileMode.CLAMP));
        canvas.drawRoundRect(edge2, r - inner, r - inner, paint);
        return bitmap;
    }

    /** Стеклянная плашка для экрана приложения: светлая кромка-градиент и полупрозрачная заливка. */
    static Drawable card(Context context, float radiusDp, boolean strong) {
        float density = context.getResources().getDisplayMetrics().density;
        float radius = radiusDp * density;
        GradientDrawable rim = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[]{strong ? 0xCCFFFFFF : 0x99FFFFFF, 0x14FFFFFF, 0x66FFFFFF});
        rim.setCornerRadius(radius);
        GradientDrawable fill = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                strong ? new int[]{0x55FFFFFF, 0x1FFFFFFF} : new int[]{0x2EFFFFFF, 0x0FFFFFFF});
        fill.setCornerRadius(radius - density);
        LayerDrawable layers = new LayerDrawable(new Drawable[]{rim, fill});
        int inset = Math.max(1, Math.round(density));
        layers.setLayerInset(1, inset, inset, inset, inset);
        return layers;
    }

    /** Фон окна приложения: тёмная основа и три размытых цветных пятна. */
    static final class Backdrop extends Drawable {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);

        @Override
        public void draw(Canvas canvas) {
            float w = getBounds().width();
            float h = getBounds().height();
            canvas.drawColor(0xFF14111F);
            float big = Math.max(w, h);
            orb(canvas, paint, w * 0.1f, h * 0.05f, big * 0.8f, 0xCC7C3AED);
            orb(canvas, paint, w * 1.0f, h * 0.55f, big * 0.6f, 0x9922D3EE);
            orb(canvas, paint, w * 0.0f, h * 0.9f, big * 0.55f, 0x88F43F5E);
        }

        @Override public void setAlpha(int alpha) {}
        @Override public void setColorFilter(ColorFilter filter) {}
        @Override public int getOpacity() { return PixelFormat.OPAQUE; }
    }
}
