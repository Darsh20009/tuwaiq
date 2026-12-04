import bcrypt from "bcryptjs";
import { User, type IUser } from "./auth.model";
import { AppError, UnauthorizedError, ConflictError, generateAccessToken, generateRefreshToken, type JwtPayload } from "../../core";
import { normalizeMobileNumber, verifyStoredPassword } from "../../core/authSecurity";

export class AuthService {
  async hashPassword(password: string): Promise<string> {
    return await bcrypt.hash(password, 10);
  }

  async comparePassword(password: string, hash: string): Promise<boolean> {
    return verifyStoredPassword(password, hash);
  }

  async registerUser(userData: any): Promise<{ user: IUser; accessToken: string; refreshToken: string }> {
    const { email, mobile, password, name } = userData;
    if (typeof name !== "string" || !name.trim()) throw new AppError("الاسم مطلوب", 400);
    if (typeof password !== "string" || password.length < 12) {
      throw new AppError("كلمة المرور يجب أن تكون 12 حرفاً على الأقل", 400);
    }
    const normalizedMobile = mobile ? normalizeMobileNumber(mobile) : undefined;
    if (mobile && !/^\d{9}$/.test(normalizedMobile || "")) {
      throw new AppError("رقم الجوال غير صحيح", 400);
    }

    // Check if user already exists
    if (email) {
      const existingEmail = await User.findOne({ email });
      if (existingEmail) throw new ConflictError("البريد الإلكتروني مسجل مسبقاً");
    }

    if (normalizedMobile) {
      const existingMobile = await User.findOne({
        $or: [
          { mobile: normalizedMobile },
          { mobile: `0${normalizedMobile}` },
          { mobile: `966${normalizedMobile}` },
          { mobile: `+966${normalizedMobile}` },
        ],
      });
      if (existingMobile) throw new ConflictError("رقم الجوال مسجل مسبقاً");
    }

    const hashedPassword = await this.hashPassword(password);

    const user = await User.create({
      name: name.trim(),
      email: email || undefined,
      mobile: normalizedMobile,
      password: hashedPassword,
      role: "user",
      status: "active",
      isPublicDonor: false,
    });

    const payload: JwtPayload = {
      userId: user._id.toString(),
      role: user.role,
      email: user.email,
      mobile: user.mobile,
    };

    const accessToken = generateAccessToken(payload);
    const refreshToken = generateRefreshToken(payload);

    return { user, accessToken, refreshToken };
  }

  async loginUser(credentials: { email?: string; mobile?: string; password?: string }): Promise<{ user: IUser; accessToken: string; refreshToken: string }> {
    const { email, mobile, password } = credentials;

    if (typeof password !== "string" || !password) {
      throw new UnauthorizedError("بيانات الدخول غير صحيحة");
    }
    const query: any = {};
    if (email) query.email = email;
    else if (mobile) {
      const cleanMobile = normalizeMobileNumber(mobile);
      if (!/^\d{9}$/.test(cleanMobile)) throw new UnauthorizedError("بيانات الدخول غير صحيحة");
      query.$or = [
        { mobile: cleanMobile },
        { mobile: `0${cleanMobile}` },
        { mobile: `966${cleanMobile}` },
        { mobile: `+966${cleanMobile}` },
        { mobile: mobile.trim() },
      ];
    }
    else throw new AppError("يجب تقديم البريد الإلكتروني أو رقم الجوال", 400);

    const user = await User.findOne(query);
    if (!user || (user.status && user.status !== "active")) throw new UnauthorizedError("بيانات الدخول غير صحيحة");

    if (!user.password) throw new UnauthorizedError("بيانات الدخول غير صحيحة");
    if (user.mustChangePassword) throw new AppError("استخدم صفحة تسجيل الدخول الرئيسية لتغيير كلمة المرور المؤقتة", 403);
    const isMatch = await this.comparePassword(password, user.password);
    if (!isMatch) throw new UnauthorizedError("بيانات الدخول غير صحيحة");

    const payload: JwtPayload = {
      userId: user._id.toString(),
      role: user.role,
      email: user.email,
      mobile: user.mobile,
      credentialVersion: user.credentialVersion || 0,
    };

    const accessToken = generateAccessToken(payload);
    const refreshToken = generateRefreshToken(payload);

    return { user, accessToken, refreshToken };
  }

  async getMe(userId: string): Promise<IUser> {
    const user = await User.findById(userId);
    if (!user) throw new UnauthorizedError("المستخدم غير موجود");
    return user;
  }

  async refreshToken(token: string): Promise<{ accessToken: string; refreshToken: string }> {
    try {
      const { verifyRefreshToken } = await import("../../core");
      const payload = verifyRefreshToken(token);
      
      const user = await User.findById(payload.userId);
      if (!user) throw new UnauthorizedError("المستخدم غير موجود");
      if (user.mustChangePassword || (user.credentialVersion || 0) !== (payload.credentialVersion || 0)) {
        throw new UnauthorizedError("أعد تسجيل الدخول");
      }

      const newPayload: JwtPayload = {
        userId: user._id.toString(),
        role: user.role,
        email: user.email,
        mobile: user.mobile,
        credentialVersion: user.credentialVersion || 0,
      };

      const accessToken = generateAccessToken(newPayload);
      const newRefreshToken = generateRefreshToken(newPayload);

      return { accessToken, refreshToken: newRefreshToken };
    } catch (err) {
      throw new UnauthorizedError("رمز التحديث غير صالح");
    }
  }
}

export const authService = new AuthService();
