import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { getAuthErrorMessage } from '../../../core/auth/auth-error.util';

@Component({
  selector: 'app-reset-password',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './reset-password.component.html',
  styleUrls: ['./reset-password.component.css']
})
export class ResetPasswordComponent implements OnInit {
  token = '';
  password = '';
  confirmPassword = '';
  showPassword = false;
  showConfirmPassword = false;
  isLoading = false;
  errorMessage = '';
  isReset = false;

  constructor(
    private route: ActivatedRoute,
    private authService: AuthService
  ) {}

  ngOnInit(): void {
    this.token = this.route.snapshot.queryParamMap.get('token') || '';
    if (!this.token) {
      this.errorMessage = 'Invalid or missing password reset token.';
    }
  }

  onSubmit(): void {
    this.errorMessage = '';
    if (!this.token) {
      this.errorMessage = 'Invalid or missing password reset token.';
      return;
    }
    if (!this.password || this.password.length < 8) {
      this.errorMessage = 'Password must be at least 8 characters long.';
      return;
    }
    if (this.password !== this.confirmPassword) {
      this.errorMessage = 'Passwords do not match.';
      return;
    }

    this.isLoading = true;
    this.authService.resetPassword(this.token, this.password).subscribe({
      next: (res) => {
        this.isLoading = false;
        if (res.success) {
          this.isReset = true;
        } else {
          this.errorMessage = res.message || 'Password reset failed.';
        }
      },
      error: (err: unknown) => {
        this.isLoading = false;
        this.errorMessage = getAuthErrorMessage(err, 'Invalid or expired password reset link.');
      }
    });
  }
}
