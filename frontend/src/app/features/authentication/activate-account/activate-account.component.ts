import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { getAuthErrorMessage } from '../../../core/auth/auth-error.util';

@Component({
  selector: 'app-activate-account',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './activate-account.component.html',
  styleUrls: ['./activate-account.component.css']
})
export class ActivateAccountComponent implements OnInit {
  token = '';
  password = '';
  confirmPassword = '';
  showPassword = false;
  showConfirmPassword = false;
  isLoading = false;
  errorMessage = '';
  isActivated = false;

  constructor(
    private route: ActivatedRoute,
    private authService: AuthService
  ) {}

  ngOnInit(): void {
    this.token = this.route.snapshot.queryParamMap.get('token') || '';
    if (!this.token) {
      this.errorMessage = 'Invalid or missing invitation token. Please use the link from your invitation email.';
    }
  }

  onSubmit(): void {
    this.errorMessage = '';

    if (!this.token) {
      this.errorMessage = 'Invalid or missing invitation token.';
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
    this.authService.activateAccount(this.token, this.password).subscribe({
      next: (res) => {
        this.isLoading = false;
        if (res.success) {
          this.isActivated = true;
        } else {
          this.errorMessage = res.message || 'Activation failed.';
        }
      },
      error: (err: unknown) => {
        this.isLoading = false;
        this.errorMessage = getAuthErrorMessage(
          err,
          'Invalid or expired invitation link. Please request a new invitation from your CMO.'
        );
      }
    });
  }
}
